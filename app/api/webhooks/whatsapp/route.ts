import { NextResponse } from 'next/server';
import {
  extractMessages,
  isSameOwnerNumber,
  normalizeNumber,
  sendWhatsAppText,
  verifyHandshake,
  verifyMetaSignature,
  type IncomingMessage,
} from '@/lib/whatsapp-cloud';
import { claimMessage, releaseMessage } from '@/lib/whatsapp-dedupe';
import { buildOwnerReplies } from '@/lib/whatsapp-bot';
import { durableRateLimit } from '@/lib/durable-rate-limit';
import { structuredLog } from '@/lib/observability';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 256 * 1024;
const RATE_LIMIT = { maxRequests: 120, windowMs: 3600_000 };

export async function GET(request: Request) {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN ?? '';
  const challenge = verifyToken
    ? verifyHandshake(new URL(request.url).searchParams, verifyToken)
    : null;
  if (challenge === null) {
    return new Response('Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

// Só estes tipos recebem o aviso "mande texto". Reação, figurinha, localização etc. são ignoradas.
const MEDIA_TYPES = new Set(['image', 'audio', 'video', 'document']);

type Outcome = 'sent' | 'skipped' | 'failed';

async function processOwnerMessage(request: Request, message: IncomingMessage, owner: string): Promise<Outcome> {
  let limit: { success: boolean };
  try {
    limit = await durableRateLimit(request, 'whatsapp-owner', RATE_LIMIT);
  } catch (error) {
    structuredLog('error', 'whatsapp.webhook_rate_limit_failed', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'failed';
  }
  if (!limit.success) {
    structuredLog('warn', 'whatsapp.webhook_rate_limited');
    return 'skipped';
  }

  let claimed: boolean;
  try {
    claimed = await claimMessage(message.id);
  } catch (error) {
    structuredLog('error', 'whatsapp.webhook_claim_failed', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'failed';
  }
  if (!claimed) {
    structuredLog('info', 'whatsapp.webhook_duplicate');
    return 'skipped';
  }

  try {
    // Sempre responde para o número configurado da dona, nunca para o `from` recebido.
    for (const reply of buildOwnerReplies(message.text)) {
      await sendWhatsAppText(owner, reply);
    }
    return 'sent';
  } catch (error) {
    // Só o nome do erro: a mensagem pode conter detalhes que não devem ir para log.
    structuredLog('error', 'whatsapp.webhook_send_failed', { reason: error instanceof Error ? error.name : 'unknown' });
    try {
      await releaseMessage(message.id);
    } catch (releaseError) {
      structuredLog('error', 'whatsapp.webhook_release_failed', {
        reason: releaseError instanceof Error ? releaseError.name : 'unknown',
      });
    }
    return 'failed';
  }
}

export async function POST(request: Request) {
  // (1) Fail-closed: sem segredo não há como verificar a assinatura, então nada é processado
  // em ambiente algum (a verificação nunca é pulada).
  const appSecret = process.env.WHATSAPP_APP_SECRET ?? '';
  if (!appSecret) {
    structuredLog('error', 'whatsapp.webhook_not_configured');
    return NextResponse.json({ error: 'Webhook não configurado' }, { status: 503 });
  }

  // (2) Corpo cru, com limite de tamanho.
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Corpo muito grande' }, { status: 413 });
  }
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: 'Corpo inválido' }, { status: 400 });
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Corpo muito grande' }, { status: 413 });
  }

  // (3) Assinatura sobre o corpo cru, antes de qualquer interpretação.
  if (!verifyMetaSignature(rawBody, request.headers.get('x-hub-signature-256'), appSecret)) {
    structuredLog('warn', 'whatsapp.webhook_invalid_signature');
    return NextResponse.json({ error: 'Assinatura inválida' }, { status: 401 });
  }

  // (4) JSON.
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  // (5) Mensagens.
  const messages = extractMessages(payload);

  // (6) Somente a dona. Variável ausente ou sem dígitos descarta tudo
  // (isSameOwnerNumber nunca casa número vazio; tolera o 9 extra de celular BR).
  const owner = normalizeNumber(process.env.WHATSAPP_OWNER_NUMBER ?? '');
  let ignored = 0;
  let failed = false;

  for (const message of messages) {
    if (!owner || !isSameOwnerNumber(owner, message.from)) {
      ignored += 1;
      continue;
    }
    // Tipos que não são texto nem mídia: sem resposta, sem limite, sem claim, sem log.
    if (message.text === null && !MEDIA_TYPES.has(message.type)) continue;
    // (7)–(10) Cada mensagem é tratada de forma independente.
    const outcome = await processOwnerMessage(request, message, owner);
    if (outcome === 'failed') failed = true;
  }

  if (ignored > 0) {
    // Só a contagem: nunca número, id ou texto de quem não é a dona.
    structuredLog('info', 'whatsapp.webhook_ignored_messages', { count: ignored });
  }

  if (failed) {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
