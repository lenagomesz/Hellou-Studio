import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockInsert = vi.fn();
const mockLt = vi.fn();
const mockSelect = vi.fn();
const mockDelete = vi.fn();
const mockFrom = vi.fn();
vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({ from: (...args: unknown[]) => mockFrom(...args) }),
}));

import { QUOTE_RETENTION_DAYS, purgeOldQuotes, saveQuote } from './quote-history';
import type { QuoteOutcome } from './quote-engine';

const outcome = {
  status: 'ok',
  quote: {
    unitCost: { filament: 1, energy: 1, wear: 1, labor: 1, total: 4 },
    quantity: 2,
    options: [{ markup: 2, unitPrice: 8, totalPrice: 16 }],
  },
  replies: [],
  notes: [],
  hasLink: false,
  input: { weightGrams: 42, hours: 3, minutes: 20, quantity: 2 },
} as Extract<QuoteOutcome, { status: 'ok' }>;

describe('quote-history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockReturnValue({ insert: mockInsert, delete: mockDelete });
    mockDelete.mockReturnValue({ lt: mockLt });
    mockLt.mockReturnValue({ select: mockSelect });
  });

  it('retem 30 dias', () => {
    expect(QUOTE_RETENTION_DAYS).toBe(30);
  });

  it('saveQuote corta input_excerpt em 500 caracteres e grava os campos', async () => {
    mockInsert.mockResolvedValue({ error: null });
    await saveQuote('user-1', 'x'.repeat(900), outcome);
    expect(mockFrom).toHaveBeenCalledWith('quote_history');
    const row = mockInsert.mock.calls[0][0];
    expect(row.input_excerpt).toHaveLength(500);
    expect(row).toMatchObject({
      created_by: 'user-1',
      weight_grams: 42,
      minutes_total: 200,
      quantity: 2,
      unit_cost: 4,
      options: outcome.quote.options,
    });
  });

  it('saveQuote arredonda minutes_total para inteiro com horas decimais', async () => {
    mockInsert.mockResolvedValue({ error: null });
    await saveQuote('u', '42g 1.33h', { ...outcome, input: { ...outcome.input, hours: 1.33, minutes: 0 } });
    expect(mockInsert.mock.calls[0][0].minutes_total).toBe(80);
  });

  it('saveQuote não corta um emoji ao meio no limite de 500', async () => {
    mockInsert.mockResolvedValue({ error: null });
    await saveQuote('u', 'x'.repeat(499) + '😀'.repeat(10), outcome);
    const excerpt: string = mockInsert.mock.calls[0][0].input_excerpt;
    expect(excerpt).toBe('x'.repeat(499) + '😀');
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(excerpt)).toBe(false);
  });

  it('saveQuote nunca lança e não loga a mensagem completa', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockInsert.mockRejectedValue(new Error('boom'));
    await expect(saveQuote('u', 'segredo'.repeat(200), outcome)).resolves.toBeUndefined();
    mockInsert.mockResolvedValue({ error: { message: 'db down' } });
    await expect(saveQuote('u', 'segredo'.repeat(200), outcome)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(spy.mock.calls)).not.toContain('segredosegredo');
    spy.mockRestore();
  });

  it('purgeOldQuotes apaga anteriores a agora - 30 dias e devolve a contagem', async () => {
    mockSelect.mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }], error: null });
    const now = new Date('2026-12-04T12:00:00.000Z');
    const count = await purgeOldQuotes(now);
    expect(mockLt).toHaveBeenCalledWith('created_at', '2026-11-04T12:00:00.000Z');
    expect(count).toBe(2);
  });

  it('purgeOldQuotes lança em caso de erro do banco', async () => {
    mockSelect.mockResolvedValue({ data: null, error: { message: 'x' } });
    await expect(purgeOldQuotes()).rejects.toThrow();
  });
});
