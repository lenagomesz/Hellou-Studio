export type ParsedQuoteMessage = {
  weightGrams: number | null;
  hours: number | null;
  minutes: number | null;
  quantity: number;
  links: string[];
};

const URL_RE = /https?:\/\/\S+/gi;
const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const WEIGHT_RE = new RegExp(
  String.raw`(?<![\d.,])${NUM}\s*(kg|gramas?|gr|g)(?![\p{L}\d])`,
  "iu",
);
const HOURS_RE = new RegExp(
  String.raw`(?<![\d.,])${NUM}\s*(?:horas?|h)(?!\p{L})`,
  "iu",
);
const MINUTES_RE = /(?<![\d.,])(\d+)\s*(?:minutos?|min)(?![\p{L}\d])/iu;
const QUANTITY_RES = [
  /(?<![\d.,])(\d+)\s*(?:unidades?|unid|un|pe[çc]as?|pçs?)(?![\p{L}\d])/iu,
  /(?<![\d.,])(\d+)\s*x(?![\p{L}\d])/iu,
];

function toNumber(raw: string): number {
  return Number(raw.replace(",", "."));
}

export function parseQuoteMessage(text: string): ParsedQuoteMessage {
  const links = text.match(URL_RE) ?? [];
  const clean = text.replace(URL_RE, " ");

  let weightGrams: number | null = null;
  const weight = WEIGHT_RE.exec(clean);
  if (weight) {
    const value = toNumber(weight[1]);
    weightGrams = weight[2].toLowerCase() === "kg" ? value * 1000 : value;
  }

  let hours: number | null = null;
  let minutes: number | null = null;
  const h = HOURS_RE.exec(clean);
  if (h) {
    hours = toNumber(h[1]);
    // "3h20": digits glued right after the h count as minutes
    const glued = /^(\d{1,2})(?![\d\p{L}])/u.exec(
      clean.slice(h.index + h[0].length),
    );
    if (glued) minutes = Number(glued[1]);
  }
  const m = MINUTES_RE.exec(clean);
  if (m) minutes = Number(m[1]);
  if (hours !== null || minutes !== null) {
    hours ??= 0;
    minutes ??= 0;
  }

  let quantity = 1;
  for (const re of QUANTITY_RES) {
    const q = re.exec(clean);
    if (q) {
      quantity = Math.min(1000, Math.max(1, Number(q[1])));
      break;
    }
  }

  return { weightGrams, hours, minutes, quantity, links };
}
