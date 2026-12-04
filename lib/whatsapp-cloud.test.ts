import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractMessages,
  isSameOwnerNumber,
  normalizeNumber,
  sendWhatsAppText,
  verifyHandshake,
  verifyMetaSignature,
} from './whatsapp-cloud';

const SECRET = 'fake-app-secret';
const sign = (body: string, secret = SECRET) =>
  'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

describe('verifyMetaSignature', () => {
  const body = '{"a":1}';
  it('accepts a valid signature', () => {
    expect(verifyMetaSignature(body, sign(body), SECRET)).toBe(true);
  });
  it('rejects a tampered body', () => {
    expect(verifyMetaSignature('{"a":2}', sign(body), SECRET)).toBe(false);
  });
  it('rejects a signature from another secret', () => {
    expect(verifyMetaSignature(body, sign(body, 'other'), SECRET)).toBe(false);
  });
  it('rejects missing, empty, malformed and wrong-length headers', () => {
    expect(verifyMetaSignature(body, null, SECRET)).toBe(false);
    expect(verifyMetaSignature(body, '', SECRET)).toBe(false);
    expect(verifyMetaSignature(body, sign(body).slice('sha256='.length), SECRET)).toBe(false);
    expect(verifyMetaSignature(body, 'sha256=abcd', SECRET)).toBe(false);
    expect(verifyMetaSignature(body, sign(body) + '00', SECRET)).toBe(false);
  });
});

describe('verifyMetaSignature hardening', () => {
  const body = '{"a":1}';
  it('rejects an empty secret even with a signature over the empty key', () => {
    expect(verifyMetaSignature(body, sign(body, ''), '')).toBe(false);
  });
  it('rejects uppercase-hex signatures', () => {
    const h = 'sha256=' + sign(body).slice('sha256='.length).toUpperCase();
    expect(verifyMetaSignature(body, h, SECRET)).toBe(false);
  });
  it('rejects same-length non-hex signatures', () => {
    expect(verifyMetaSignature(body, 'sha256=' + 'z'.repeat(64), SECRET)).toBe(false);
  });
});

describe('verifyHandshake', () => {
  const p = (o: Record<string, string>) => new URLSearchParams(o);
  it('returns the challenge with right token', () => {
    expect(
      verifyHandshake(p({ 'hub.mode': 'subscribe', 'hub.verify_token': 'tok', 'hub.challenge': '123' }), 'tok'),
    ).toBe('123');
  });
  it('returns null on wrong token or mode', () => {
    expect(
      verifyHandshake(p({ 'hub.mode': 'subscribe', 'hub.verify_token': 'bad', 'hub.challenge': '123' }), 'tok'),
    ).toBeNull();
    expect(
      verifyHandshake(p({ 'hub.mode': 'other', 'hub.verify_token': 'tok', 'hub.challenge': '123' }), 'tok'),
    ).toBeNull();
    expect(verifyHandshake(p({}), 'tok')).toBeNull();
  });
});

describe('normalizeNumber', () => {
  it('keeps only digits', () => {
    expect(normalizeNumber('+55 (47) 99999-9999')).toBe('5547999999999');
  });
});

describe('isSameOwnerNumber', () => {
  it('matches equal numbers after normalization', () => {
    expect(isSameOwnerNumber('+55 (47) 99999-9999', '5547999999999')).toBe(true);
  });
  it('matches a BR mobile with and without the extra 9 after the DDD, both directions', () => {
    expect(isSameOwnerNumber('5547999999999', '554799999999')).toBe(true);
    expect(isSameOwnerNumber('554799999999', '5547999999999')).toBe(true);
    expect(isSameOwnerNumber('5547987654321', '554787654321')).toBe(true);
  });
  it('does not match when the removed digit is not a 9', () => {
    expect(isSameOwnerNumber('5547887654321', '554787654321')).toBe(false);
  });
  it('does not match different numbers or different DDDs', () => {
    expect(isSameOwnerNumber('5547999999999', '5547999999998')).toBe(false);
    expect(isSameOwnerNumber('5547999999999', '554899999999')).toBe(false);
    expect(isSameOwnerNumber('5547999999999', '5511988887777')).toBe(false);
  });
  it('only applies the 9 rule to numbers starting with 55', () => {
    expect(isSameOwnerNumber('1247999999999', '124799999999')).toBe(false);
  });
  it('does not apply the 9 rule for other length pairs', () => {
    expect(isSameOwnerNumber('55479999999999', '5547999999999')).toBe(false);
  });
  it('an empty owner matches nothing', () => {
    expect(isSameOwnerNumber('', '')).toBe(false);
    expect(isSameOwnerNumber('', 'abc')).toBe(false);
    expect(isSameOwnerNumber('+ ( ) -', '')).toBe(false);
    expect(isSameOwnerNumber('5547999999999', '')).toBe(false);
  });
});

const wrap = (value: unknown) => ({ entry: [{ changes: [{ value }] }] });

describe('extractMessages', () => {
  it('parses a text message', () => {
    const payload = wrap({
      messages: [{ id: 'wamid.1', from: '5547999999999', type: 'text', text: { body: '42g 3h20' } }],
    });
    expect(extractMessages(payload)).toEqual([
      { id: 'wamid.1', from: '5547999999999', type: 'text', text: '42g 3h20' },
    ]);
  });
  it('ignores statuses', () => {
    expect(extractMessages(wrap({ statuses: [{ id: 'x', status: 'sent' }] }))).toEqual([]);
  });
  it('gives null text for images', () => {
    const payload = wrap({ messages: [{ id: 'wamid.2', from: '5547999999999', type: 'image', image: { id: 'i' } }] });
    expect(extractMessages(payload)).toEqual([
      { id: 'wamid.2', from: '5547999999999', type: 'image', text: null },
    ]);
  });
  it('gives null text when text.body is not a string', () => {
    const payload = wrap({ messages: [{ id: 'w', from: '1', type: 'text', text: { body: 5 } }] });
    expect(extractMessages(payload)).toEqual([{ id: 'w', from: '1', type: 'text', text: null }]);
  });
  it('returns [] for unexpected shapes', () => {
    expect(extractMessages(null)).toEqual([]);
    expect(extractMessages('oops')).toEqual([]);
    expect(extractMessages({})).toEqual([]);
    expect(extractMessages({ entry: 'x' })).toEqual([]);
    expect(extractMessages({ entry: [null, { changes: 5 }, { changes: [null, { value: 3 }] }] })).toEqual([]);
    expect(extractMessages(wrap({ messages: [null, 1, { id: 5 }, { id: 'a' }] }))).toEqual([]);
  });
});

describe('sendWhatsAppText', () => {
  const TOKEN = 'fake-access-token';
  const TO = '5547999999999';
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', TOKEN);
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '12345');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('posts to the Graph API with the exact shape', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await sendWhatsAppText(TO, 'olá');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v21.0/12345/messages');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: 'whatsapp',
      to: TO,
      type: 'text',
      text: { body: 'olá' },
    });
  });

  it('throws without leaking token or number on 400', async () => {
    fetchMock.mockResolvedValue(new Response(`bad ${TOKEN} ${TO}`, { status: 400 }));
    const err = (await sendWhatsAppText(TO, 'segredo').then(
      () => null,
      (e: unknown) => e,
    )) as Error;
    expect(err).toBeInstanceOf(Error);
    expect(err.message).not.toContain(TOKEN);
    expect(err.message).not.toContain(TO);
    expect(err.message).not.toContain('segredo');
  });

  it('throws a generic error when fetch rejects', async () => {
    fetchMock.mockRejectedValue(new Error(`boom ${TOKEN} ${TO} segredo`));
    const err = (await sendWhatsAppText(TO, 'segredo').then(
      () => null,
      (e: unknown) => e,
    )) as Error;
    expect(err).toBeInstanceOf(Error);
    for (const s of [TOKEN, TO, 'segredo']) expect(err.message).not.toContain(s);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('throws when phone number id is missing', async () => {
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '');
    await expect(sendWhatsAppText(TO, 'x')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when env vars are missing', async () => {
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', '');
    await expect(sendWhatsAppText(TO, 'x')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
