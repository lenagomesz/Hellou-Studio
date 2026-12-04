import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mockRequirePermission = vi.fn();
vi.mock('@/lib/api', () => ({
  requirePermission: (...args: unknown[]) => mockRequirePermission(...args),
}));

const mockRateLimit = vi.fn();
vi.mock('@/lib/durable-rate-limit', () => ({
  durableRateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

const mockSaveQuote = vi.fn();
vi.mock('@/lib/quote-history', () => ({
  saveQuote: (...args: unknown[]) => mockSaveQuote(...args),
}));

const mockBuildQuote = vi.fn();
vi.mock('@/lib/quote-engine', () => ({
  buildQuote: (...args: unknown[]) => mockBuildQuote(...args),
}));

import { POST } from '../route';

function makeRequest(body: unknown, raw = false): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? (body as string) : JSON.stringify(body),
  });
}

const okOutcome = { status: 'ok', quote: {}, replies: [], notes: [], hasLink: false, input: {} };
const needsData = { status: 'needs_data', missing: ['weight'], outOfRange: false, helpText: 'x', notes: [], hasLink: true };

describe('POST /api/admin/quote', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequirePermission.mockResolvedValue({ user: { id: 'admin-1' } });
    mockRateLimit.mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() + 1000 });
    mockSaveQuote.mockResolvedValue(undefined);
    mockBuildQuote.mockReturnValue(okOutcome);
  });

  it('bloqueia sem permissão', async () => {
    mockRequirePermission.mockResolvedValue({
      response: NextResponse.json({ error: 'Sem permissão' }, { status: 403 }),
    });
    const res = await POST(makeRequest({ message: '42g 3h20' }));
    expect(res.status).toBe(403);
    expect(mockRequirePermission).toHaveBeenCalledWith('requests.manage');
    expect(mockBuildQuote).not.toHaveBeenCalled();
  });

  it('400 para JSON inválido', async () => {
    const res = await POST(makeRequest('{nope', true));
    expect(res.status).toBe(400);
  });

  it('400 para mensagem vazia, ausente ou não-string', async () => {
    expect((await POST(makeRequest({ message: '   ' }))).status).toBe(400);
    expect((await POST(makeRequest({}))).status).toBe(400);
    expect((await POST(makeRequest({ message: 5 }))).status).toBe(400);
    expect(mockBuildQuote).not.toHaveBeenCalled();
  });

  it('400 para mensagem com 4001 caracteres', async () => {
    const res = await POST(makeRequest({ message: 'a'.repeat(4001) }));
    expect(res.status).toBe(400);
    expect(mockBuildQuote).not.toHaveBeenCalled();
  });

  it('200 ok salva uma vez', async () => {
    const res = await POST(makeRequest({ message: '42g 3h20' }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(mockBuildQuote).toHaveBeenCalledWith('42g 3h20');
    expect(mockSaveQuote).toHaveBeenCalledTimes(1);
    expect(mockSaveQuote).toHaveBeenCalledWith('admin-1', '42g 3h20', okOutcome);
    expect(mockRateLimit.mock.calls[0][1]).toBe('quote:admin-1');
    expect(mockRateLimit.mock.calls[0][2]).toEqual({ maxRequests: 120, windowMs: 3600_000 });
  });

  it('needs_data não salva', async () => {
    mockBuildQuote.mockReturnValue(needsData);
    const res = await POST(makeRequest({ message: 'https://makerworld.com/x' }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe('needs_data');
    expect(mockSaveQuote).not.toHaveBeenCalled();
  });

  it('429 com Retry-After quando o limite é excedido', async () => {
    mockRateLimit.mockResolvedValue({ success: false, remaining: 0, resetAt: Date.now() + 30_000 });
    const res = await POST(makeRequest({ message: '42g 3h20' }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(mockBuildQuote).not.toHaveBeenCalled();
  });

  it('falha ao salvar não derruba a resposta', async () => {
    mockSaveQuote.mockRejectedValue(new Error('db'));
    const res = await POST(makeRequest({ message: '42g 3h20' }));
    expect(res.status).toBe(200);
    mockSaveQuote.mockImplementation(() => { throw new Error('sync'); });
    const res2 = await POST(makeRequest({ message: '42g 3h20' }));
    expect(res2.status).toBe(200);
  });
});
