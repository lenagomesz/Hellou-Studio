import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockSend = vi.fn();
vi.mock('@/lib/whatsapp-cloud', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/whatsapp-cloud')>();
  return { ...actual, sendWhatsAppText: (...args: unknown[]) => mockSend(...args) };
});

const mockClaim = vi.fn();
const mockRelease = vi.fn();
vi.mock('@/lib/whatsapp-dedupe', () => ({
  claimMessage: (...args: unknown[]) => mockClaim(...args),
  releaseMessage: (...args: unknown[]) => mockRelease(...args),
}));

const mockRateLimit = vi.fn();
vi.mock('@/lib/durable-rate-limit', () => ({
  durableRateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

const mockLog = vi.fn();
vi.mock('@/lib/observability', () => ({
  structuredLog: (...args: unknown[]) => mockLog(...args),
}));

import { GET, POST } from '../route';

const SECRET = 'fake-app-secret';
const OWNER = '5547999999999';
const STRANGER = '5511988887777';
const URL_BASE = 'http://localhost:3000/api/webhooks/whatsapp';

function sign(body: string, secret = SECRET) {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function payload(messages: unknown[]) {
  return {
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages } }] }],
  };
}

function textMsg(id: string, from: string, body: string) {
  return { id, from, type: 'text', timestamp: '1', text: { body } };
}

function post(body: string, signature: string | null = sign(body), extraHeaders: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extraHeaders };
  if (signature !== null) headers['X-Hub-Signature-256'] = signature;
  return new NextRequest(URL_BASE, { method: 'POST', headers, body });
}

function postJson(value: unknown) {
  return post(JSON.stringify(value));
}

function loggedText() {
  return JSON.stringify(mockLog.mock.calls);
}

describe('GET /api/webhooks/whatsapp', () => {
  beforeEach(() => {
    vi.stubEnv('WHATSAPP_VERIFY_TOKEN', 'fake-verify-token');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('devolve o challenge como texto puro com token certo', async () => {
    const res = await GET(new NextRequest(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=fake-verify-token&hub.challenge=12345`));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('12345');
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/);
  });

  it('403 com token errado', async () => {
    const res = await GET(new NextRequest(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=12345`));
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('12345');
  });

  it('403 quando WHATSAPP_VERIFY_TOKEN não está configurado', async () => {
    vi.stubEnv('WHATSAPP_VERIFY_TOKEN', '');
    const res = await GET(new NextRequest(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=&hub.challenge=12345`));
    expect(res.status).toBe(403);
  });
});

describe('POST /api/webhooks/whatsapp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('WHATSAPP_APP_SECRET', SECRET);
    vi.stubEnv('WHATSAPP_OWNER_NUMBER', OWNER);
    mockSend.mockResolvedValue(undefined);
    mockClaim.mockResolvedValue(true);
    mockRelease.mockResolvedValue(undefined);
    mockRateLimit.mockResolvedValue({ success: true, remaining: 100, resetAt: Date.now() + 1000 });
  });
  afterEach(() => vi.unstubAllEnvs());

  function expectNothingProcessed() {
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
    expect(mockRateLimit).not.toHaveBeenCalled();
  }

  it('401 sem assinatura', async () => {
    const res = await POST(post(JSON.stringify(payload([textMsg('wamid.1', OWNER, '42g 3h20')])), null));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Assinatura inválida' });
    expectNothingProcessed();
  });

  it('401 com assinatura de outro segredo', async () => {
    const body = JSON.stringify(payload([textMsg('wamid.1', OWNER, '42g 3h20')]));
    const res = await POST(post(body, sign(body, 'outro-segredo')));
    expect(res.status).toBe(401);
    expectNothingProcessed();
  });

  it('401 com corpo adulterado depois de assinado', async () => {
    const body = JSON.stringify(payload([textMsg('wamid.1', OWNER, '42g 3h20')]));
    const tampered = body.replace('42g', '99g');
    const res = await POST(post(tampered, sign(body)));
    expect(res.status).toBe(401);
    expectNothingProcessed();
  });

  it('mensagem da dona com "42g 3h20" envia 5 textos para o número dela', async () => {
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(mockClaim).toHaveBeenCalledWith('wamid.1');
    expect(mockSend).toHaveBeenCalledTimes(5);
    for (const call of mockSend.mock.calls) {
      expect(call[0]).toBe(OWNER);
      expect(typeof call[1]).toBe('string');
    }
    expect(mockRateLimit).toHaveBeenCalledWith(expect.anything(), 'whatsapp-owner', { maxRequests: 120, windowMs: 3600_000 });
  });

  it('aceita o número da dona formatado na variável de ambiente', async () => {
    vi.stubEnv('WHATSAPP_OWNER_NUMBER', '+55 (47) 99999-9999');
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(5);
    expect(mockSend.mock.calls[0][0]).toBe(OWNER);
  });

  it('remetente desconhecido: 200, zero envios, zero claim, sem logar número nem texto', async () => {
    const res = await POST(postJson(payload([textMsg('wamid.9', STRANGER, 'texto secreto do cliente')])));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expectNothingProcessed();
    expect(mockRelease).not.toHaveBeenCalled();
    const logged = loggedText();
    expect(logged).not.toContain(STRANGER);
    expect(logged).not.toContain('texto secreto');
    expect(logged).not.toContain('wamid.9');
  });

  it('WHATSAPP_OWNER_NUMBER ausente descarta tudo', async () => {
    vi.stubEnv('WHATSAPP_OWNER_NUMBER', '');
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(200);
    expectNothingProcessed();
  });

  it('WHATSAPP_OWNER_NUMBER sem dígitos não casa com remetente sem dígitos', async () => {
    vi.stubEnv('WHATSAPP_OWNER_NUMBER', '+ ( ) -');
    const res = await POST(postJson(payload([textMsg('wamid.1', 'abc', '42g 3h20')])));
    expect(res.status).toBe(200);
    expectNothingProcessed();
  });

  it('mesma mensagem duas vezes (claim false) envia zero', async () => {
    mockClaim.mockResolvedValue(false);
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(200);
    expect(mockClaim).toHaveBeenCalledWith('wamid.1');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('mídia da dona envia 1 texto', async () => {
    const res = await POST(postJson(payload([{ id: 'wamid.2', from: OWNER, type: 'image', image: { id: 'm1' } }])));
    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe(OWNER);
  });

  it.each(['reaction', 'sticker', 'location', 'interactive', 'contacts', 'button', 'unsupported'])(
    'tipo %s da dona é ignorado em silêncio: 200, zero envios, zero claim, zero uso do limite, sem logar conteúdo',
    async (type) => {
      const res = await POST(postJson(payload([
        { id: 'wamid.r1', from: OWNER, type, [type]: { emoji: '👍', secret: 'conteudo-privado' } },
      ])));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ received: true });
      expectNothingProcessed();
      expect(mockRelease).not.toHaveBeenCalled();
      const logged = loggedText();
      expect(logged).not.toContain('conteudo-privado');
      expect(logged).not.toContain('wamid.r1');
    },
  );

  it.each(['image', 'audio', 'video', 'document'])('mídia %s da dona envia 1 aviso', async (type) => {
    const res = await POST(postJson(payload([{ id: 'wamid.m', from: OWNER, type, [type]: { id: 'm1' } }])));
    expect(res.status).toBe(200);
    expect(mockClaim).toHaveBeenCalledWith('wamid.m');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe(OWNER);
    expect(mockSend.mock.calls[0][1]).toMatch(/^Não consigo/);
  });

  it('payload de statuses: 200 sem envios', async () => {
    const body = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'wamid.1', status: 'delivered', recipient_id: OWNER }] } }] }],
    };
    const res = await POST(postJson(body));
    expect(res.status).toBe(200);
    expectNothingProcessed();
  });

  it('falha no envio libera o id e devolve 500 genérico', async () => {
    mockSend.mockRejectedValue(new Error('WhatsApp send failed: HTTP 400'));
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Erro interno' });
    expect(mockRelease).toHaveBeenCalledWith('wamid.1');
    const logged = loggedText();
    expect(logged).not.toContain(OWNER);
    expect(logged).not.toContain('42g');
  });

  it('falha no envio e falha ao liberar ainda devolve 500', async () => {
    mockSend.mockRejectedValue(new Error('x'));
    mockRelease.mockRejectedValue(new Error('db down'));
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Erro interno' });
  });

  it('erro no claim devolve 500 sem enviar', async () => {
    mockClaim.mockRejectedValue(new Error('db down'));
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Erro interno' });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('segredo ausente em produção devolve 503 e não processa', async () => {
    vi.stubEnv('WHATSAPP_APP_SECRET', '');
    vi.stubEnv('NODE_ENV', 'production');
    const body = JSON.stringify(payload([textMsg('wamid.1', OWNER, '42g 3h20')]));
    const res = await POST(post(body, sign(body, '')));
    expect(res.status).toBe(503);
    expectNothingProcessed();
  });

  it('segredo ausente fora de produção também não processa (fail-closed)', async () => {
    vi.stubEnv('WHATSAPP_APP_SECRET', '');
    vi.stubEnv('NODE_ENV', 'development');
    const body = JSON.stringify(payload([textMsg('wamid.1', OWNER, '42g 3h20')]));
    const res = await POST(post(body, sign(body, '')));
    expect(res.status).toBe(503);
    expectNothingProcessed();
  });

  it('JSON inválido com assinatura válida devolve 400', async () => {
    const res = await POST(post('{nope'));
    expect(res.status).toBe(400);
    expectNothingProcessed();
  });

  it('corpo acima de 256 KB devolve 413 sem processar', async () => {
    const big = JSON.stringify({ pad: 'x'.repeat(256 * 1024) });
    const res = await POST(post(big));
    expect(res.status).toBe(413);
    expectNothingProcessed();
  });

  it('content-length declarado acima do limite devolve 413', async () => {
    const body = JSON.stringify(payload([]));
    const res = await POST(post(body, sign(body), { 'Content-Length': String(300 * 1024) }));
    expect(res.status).toBe(413);
    expectNothingProcessed();
  });

  it('limite de uso excedido devolve 200 sem envios', async () => {
    mockRateLimit.mockResolvedValue({ success: false, remaining: 0, resetAt: Date.now() + 1000 });
    const res = await POST(postJson(payload([textMsg('wamid.1', OWNER, '42g 3h20')])));
    expect(res.status).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it('processa várias mensagens de forma independente, só as da dona', async () => {
    const res = await POST(postJson(payload([
      textMsg('wamid.1', OWNER, '42g 3h20'),
      textMsg('wamid.2', STRANGER, 'oi'),
      { id: 'wamid.3', from: OWNER, type: 'audio', audio: { id: 'a' } },
    ])));
    expect(res.status).toBe(200);
    expect(mockClaim.mock.calls.map((c) => c[0])).toEqual(['wamid.1', 'wamid.3']);
    expect(mockSend).toHaveBeenCalledTimes(6);
    for (const call of mockSend.mock.calls) expect(call[0]).toBe(OWNER);
  });

  it('duplicada não impede as outras mensagens do mesmo payload', async () => {
    mockClaim.mockImplementation(async (id: string) => id !== 'wamid.1');
    const res = await POST(postJson(payload([
      textMsg('wamid.1', OWNER, '42g 3h20'),
      { id: 'wamid.2', from: OWNER, type: 'image', image: { id: 'i' } },
    ])));
    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('falha numa mensagem libera só ela e continua as outras; devolve 500', async () => {
    mockSend.mockImplementation(async (_to: string, body: string) => {
      if (body.startsWith('Não consigo')) throw new Error('fail');
    });
    const res = await POST(postJson(payload([
      { id: 'wamid.1', from: OWNER, type: 'image', image: { id: 'i' } },
      textMsg('wamid.2', OWNER, '42g 3h20'),
    ])));
    expect(res.status).toBe(500);
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledWith('wamid.1');
    expect(mockClaim).toHaveBeenCalledWith('wamid.2');
    expect(mockSend).toHaveBeenCalledTimes(6);
  });

  it('6 mensagens de estranhos seguidas de uma da dona ainda respondem a dona', async () => {
    const msgs = [
      ...Array.from({ length: 6 }, (_, i) => textMsg(`wamid.s${i}`, STRANGER, 'oi')),
      { id: 'wamid.owner', from: OWNER, type: 'image', image: { id: 'i' } },
    ];
    const res = await POST(postJson(payload(msgs)));
    expect(res.status).toBe(200);
    expect(mockClaim.mock.calls.map((c) => c[0])).toEqual(['wamid.owner']);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe(OWNER);
  });

  it('mesmo id duas vezes no mesmo payload envia uma rodada só', async () => {
    mockClaim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const res = await POST(postJson(payload([
      textMsg('wamid.1', OWNER, '42g 3h20'),
      textMsg('wamid.1', OWNER, '42g 3h20'),
    ])));
    expect(res.status).toBe(200);
    expect(mockClaim).toHaveBeenCalledTimes(2);
    expect(mockSend).toHaveBeenCalledTimes(5);
  });

  it('erro no rate limit marca só aquela mensagem como falha, continua as outras e devolve 500', async () => {
    mockRateLimit
      .mockRejectedValueOnce(new Error('rate limit down 5547999999999'))
      .mockResolvedValue({ success: true, remaining: 100, resetAt: Date.now() + 1000 });
    const res = await POST(postJson(payload([
      textMsg('wamid.1', OWNER, '42g 3h20'),
      { id: 'wamid.2', from: OWNER, type: 'image', image: { id: 'i' } },
    ])));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Erro interno' });
    expect(mockClaim.mock.calls.map((c) => c[0])).toEqual(['wamid.2']);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockRelease).not.toHaveBeenCalled();
    expect(loggedText()).not.toContain(OWNER);
  });

  it('remetente BR sem o 9 extra casa com a dona e a resposta vai para o número configurado', async () => {
    const res = await POST(postJson(payload([
      { id: 'wamid.1', from: '554799999999', type: 'image', image: { id: 'i' } },
    ])));
    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe(OWNER);
  });

  it('remetente BR com outro dígito no lugar do 9 é descartado', async () => {
    const res = await POST(postJson(payload([
      { id: 'wamid.1', from: '554789999999', type: 'image', image: { id: 'i' } },
    ])));
    expect(res.status).toBe(200);
    expectNothingProcessed();
  });
});
