import { getSupabaseAdmin } from '@/lib/supabase';

export const MESSAGE_CLAIM_RETENTION_DAYS = 7;
const TABLE = 'whatsapp_message_claims';
const UNIQUE_VIOLATION = '23505';

/** Reivindica o id da mensagem. true = primeira vez; false = já reivindicado. Outros erros lançam. */
export async function claimMessage(messageId: string): Promise<boolean> {
  const { error } = await getSupabaseAdmin().from(TABLE).insert({ message_id: messageId });
  if (!error) return true;
  if (error.code === UNIQUE_VIOLATION) return false;
  throw new Error(`Falha ao reivindicar mensagem: ${error.message}`);
}

/** Libera a reivindicação (usado quando o envio da resposta falha). */
export async function releaseMessage(messageId: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from(TABLE).delete().eq('message_id', messageId);
  if (error) throw new Error(`Falha ao liberar mensagem: ${error.message}`);
}

/** Apaga reivindicações mais antigas que a retenção. */
export async function purgeOldMessageClaims(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - MESSAGE_CLAIM_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await getSupabaseAdmin().from(TABLE).delete().lt('created_at', cutoff);
  if (error) throw new Error(`Falha ao limpar reivindicações de mensagens: ${error.message}`);
}
