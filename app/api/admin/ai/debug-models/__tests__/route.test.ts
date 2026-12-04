import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const mockRequirePermission = vi.fn();
vi.mock('@/lib/api', () => ({
  requirePermission: (...args: unknown[]) => mockRequirePermission(...args),
}));

const mockGenerateContent = vi.fn();
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return { generateContent: mockGenerateContent };
    }
  },
}));

import { GET } from '../route';

describe('GET /api/admin/ai/debug-models', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_GENAI_API_KEY = 'test-key';
  });

  it('bloqueia visitantes sem consumir a cota do Gemini', async () => {
    mockRequirePermission.mockResolvedValue({
      response: NextResponse.json({ error: 'Não autenticado' }, { status: 401 }),
    });

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('bloqueia administradores sem a permissão settings.manage', async () => {
    mockRequirePermission.mockResolvedValue({
      response: NextResponse.json({ error: 'Sem permissão' }, { status: 403 }),
    });

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mockRequirePermission).toHaveBeenCalledWith('settings.manage');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('executa o diagnóstico para quem tem permissão', async () => {
    mockRequirePermission.mockResolvedValue({ user: { id: 'admin-1' } });
    mockGenerateContent.mockResolvedValue({});

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.recommendedModel).toBe('gemini-3.5-flash');
    expect(mockGenerateContent).toHaveBeenCalled();
  });
});
