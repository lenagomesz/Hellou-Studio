import { getSupabaseAdmin } from '@/lib/supabase';
import type { QuoteOutcome } from '@/lib/quote-engine';

export const QUOTE_RETENTION_DAYS = 30;
const EXCERPT_MAX_CHARS = 500;

/** Grava o orçamento no histórico. Nunca lança: falhas só vão para o log (sem a mensagem). */
export async function saveQuote(
  userId: string,
  message: string,
  outcome: Extract<QuoteOutcome, { status: 'ok' }>,
): Promise<void> {
  try {
    const { error } = await getSupabaseAdmin().from('quote_history').insert({
      created_by: userId,
      // corta por code point para não deixar meio emoji (surrogate solto)
      input_excerpt: Array.from(message).slice(0, EXCERPT_MAX_CHARS).join(''),
      weight_grams: outcome.input.weightGrams,
      // minutes_total é inteiro no banco; horas decimais (1.33h) geram frações
      minutes_total: Math.round(outcome.input.hours * 60 + outcome.input.minutes),
      quantity: outcome.quote.quantity,
      unit_cost: outcome.quote.unitCost.total,
      options: outcome.quote.options,
    });
    if (error) console.error('[quote-history] falha ao salvar orçamento:', error.message);
  } catch (error) {
    console.error('[quote-history] falha ao salvar orçamento:', error instanceof Error ? error.message : 'erro desconhecido');
  }
}

/** Apaga orçamentos mais antigos que a retenção e devolve quantos foram removidos. */
export async function purgeOldQuotes(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - QUOTE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await getSupabaseAdmin()
    .from('quote_history')
    .delete()
    .lt('created_at', cutoff)
    .select('id');
  if (error) throw new Error(`Falha ao limpar histórico de orçamentos: ${error.message}`);
  return data?.length ?? 0;
}
