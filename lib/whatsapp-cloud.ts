import { createHmac, timingSafeEqual } from "node:crypto";

const GRAPH_VERSION = "v21.0";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function verifyMetaSignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): boolean {
  if (!appSecret) return false;
  if (!header || !header.startsWith("sha256=")) return false;
  const received = header.slice("sha256=".length);
  const expected = createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");
  return safeEqual(received, expected);
}

export function verifyHandshake(
  params: URLSearchParams,
  verifyToken: string,
): string | null {
  if (params.get("hub.mode") !== "subscribe") return null;
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");
  if (!token || challenge === null || !verifyToken) return null;
  return safeEqual(token, verifyToken) ? challenge : null;
}

export function normalizeNumber(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Compara o número da dona com o remetente. Iguais após normalizar, ou (só Brasil, DDI 55)
 * um com 13 dígitos e o outro com 12, quando tirar o 9 logo após o DDD do de 13 os iguala
 * (o wa_id da Meta às vezes omite esse 9). Número vazio nunca casa.
 */
export function isSameOwnerNumber(a: string, b: string): boolean {
  const x = normalizeNumber(a);
  const y = normalizeNumber(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (!x.startsWith("55") || !y.startsWith("55")) return false;
  const [long, short] = x.length > y.length ? [x, y] : [y, x];
  if (long.length !== 13 || short.length !== 12) return false;
  if (long[4] !== "9") return false;
  return long.slice(0, 4) + long.slice(5) === short;
}

export type IncomingMessage = {
  id: string;
  from: string;
  type: string;
  text: string | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function extractMessages(payload: unknown): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  if (!isRecord(payload) || !Array.isArray(payload.entry)) return out;
  for (const entry of payload.entry) {
    if (!isRecord(entry) || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (!isRecord(change) || !isRecord(change.value)) continue;
      const messages = change.value.messages;
      if (!Array.isArray(messages)) continue;
      for (const m of messages) {
        if (!isRecord(m)) continue;
        const { id, from, type } = m;
        if (
          typeof id !== "string" ||
          typeof from !== "string" ||
          typeof type !== "string"
        )
          continue;
        const body = isRecord(m.text) ? m.text.body : undefined;
        const text = type === "text" && typeof body === "string" ? body : null;
        out.push({ id, from, type, text });
      }
    }
  }
  return out;
}

export async function sendWhatsAppText(
  to: string,
  body: string,
): Promise<void> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    throw new Error("WhatsApp send failed: missing configuration");
  }
  let res: Response;
  try {
    res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
  } catch {
    throw new Error("WhatsApp send failed: network error");
  }
  if (!res.ok) {
    throw new Error(`WhatsApp send failed: HTTP ${res.status}`);
  }
}
