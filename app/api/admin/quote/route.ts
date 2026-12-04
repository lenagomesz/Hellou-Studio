import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/api';
import { durableRateLimit } from '@/lib/durable-rate-limit';
import { buildQuote } from '@/lib/quote-engine';
import { saveQuote } from '@/lib/quote-history';

export const runtime = 'nodejs';

const MAX_MESSAGE_CHARS = 4000;

export async function POST(request: Request) {
  const auth = await requirePermission('requests.manage');
  if (auth.response) return auth.response;

  const limit = await durableRateLimit(request, `quote:${auth.user.id}`, { maxRequests: 120, windowMs: 3600_000 });
  if (!limit.success) {
    return NextResponse.json(
      { error: 'Muitos orçamentos em pouco tempo. Tente novamente em instantes.' },
      { status: 429, headers: { 'Retry-After': String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message !== 'string' || message.trim().length === 0) {
    return NextResponse.json({ error: 'Informe a mensagem do cliente.' }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return NextResponse.json({ error: `A mensagem deve ter no máximo ${MAX_MESSAGE_CHARS} caracteres.` }, { status: 400 });
  }

  const outcome = buildQuote(message);

  if (outcome.status === 'ok') {
    try {
      await saveQuote(auth.user.id, message, outcome);
    } catch {
      // O histórico é secundário: nunca derruba a resposta.
    }
  }

  return NextResponse.json(outcome);
}
