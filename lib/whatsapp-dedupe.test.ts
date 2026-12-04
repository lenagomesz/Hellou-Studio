import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockInsert = vi.fn();
const mockEq = vi.fn();
const mockLt = vi.fn();
const mockDelete = vi.fn();
const mockFrom = vi.fn();
vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({ from: (...args: unknown[]) => mockFrom(...args) }),
}));

import {
  MESSAGE_CLAIM_RETENTION_DAYS,
  claimMessage,
  purgeOldMessageClaims,
  releaseMessage,
} from './whatsapp-dedupe';

describe('whatsapp-dedupe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockReturnValue({ insert: mockInsert, delete: mockDelete });
    mockDelete.mockReturnValue({ eq: mockEq, lt: mockLt });
  });

  it('retem 7 dias', () => {
    expect(MESSAGE_CLAIM_RETENTION_DAYS).toBe(7);
  });

  it('claimMessage devolve true no primeiro insert e grava só o id', async () => {
    mockInsert.mockResolvedValue({ error: null });
    await expect(claimMessage('wamid.1')).resolves.toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('whatsapp_message_claims');
    expect(mockInsert).toHaveBeenCalledWith({ message_id: 'wamid.1' });
  });

  it('claimMessage devolve false em violação de unicidade (23505)', async () => {
    mockInsert.mockResolvedValue({ error: { code: '23505', message: 'dup' } });
    await expect(claimMessage('wamid.1')).resolves.toBe(false);
  });

  it('claimMessage lança em outro erro', async () => {
    mockInsert.mockResolvedValue({ error: { code: '08006', message: 'db down' } });
    await expect(claimMessage('wamid.1')).rejects.toThrow();
  });

  it('releaseMessage apaga pelo id', async () => {
    mockEq.mockResolvedValue({ error: null });
    await releaseMessage('wamid.1');
    expect(mockFrom).toHaveBeenCalledWith('whatsapp_message_claims');
    expect(mockEq).toHaveBeenCalledWith('message_id', 'wamid.1');
  });

  it('releaseMessage lança em erro do banco', async () => {
    mockEq.mockResolvedValue({ error: { message: 'x' } });
    await expect(releaseMessage('wamid.1')).rejects.toThrow();
  });

  it('purgeOldMessageClaims apaga anteriores a agora - 7 dias', async () => {
    mockLt.mockResolvedValue({ error: null });
    await purgeOldMessageClaims(new Date('2026-12-04T12:00:00.000Z'));
    expect(mockLt).toHaveBeenCalledWith('created_at', '2026-11-27T12:00:00.000Z');
  });

  it('purgeOldMessageClaims lança em erro do banco', async () => {
    mockLt.mockResolvedValue({ error: { message: 'x' } });
    await expect(purgeOldMessageClaims()).rejects.toThrow();
  });
});
