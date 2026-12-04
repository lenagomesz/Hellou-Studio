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
];
const TIMES_RE = /(?<![\d.,])(\d+)\s*x(?![\p{L}\d])/giu;
const INSTALLMENT_BEFORE_RE =
  /(?:\b(?:em|até|ate|de)\s*|R\$\s*[\d.,]+\s*(?:\p{L}+\s*)?)$/iu;
const INSTALLMENT_AFTER_RE = /^\s*(?:sem\s+juros|de\s+R\$)/i;

function toNumber(raw: string): number {
  return Number(raw.replace(",", "."));
}

export function parseQuoteMessage(text: string): ParsedQuoteMessage {
  const links = text.match(URL_RE) ?? [];
  const clean = text.replace(URL_RE, " ");

  let weightGrams: number | null = null;
  const weight = WEIGHT_RE.exec(clean);
  if (weight) {
    const unit = weight[2].toLowerCase();
    // "1.200g": dot + exactly three digits before a gram unit is thousands
    const raw =
      unit !== "kg" && /^\d{1,3}\.\d{3}$/.test(weight[1])
        ? weight[1].replace(".", "")
        : weight[1];
    const value = toNumber(raw);
    weightGrams = unit === "kg" ? value * 1000 : value;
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
  let qty: string | null = null;
  for (const re of QUANTITY_RES) {
    qty = re.exec(clean)?.[1] ?? null;
    if (qty) break;
  }
  if (!qty) {
    // "Nx" is a quantity unless it reads as an installment ("em 3x")
    for (const x of clean.matchAll(TIMES_RE)) {
      const before = clean.slice(0, x.index);
      const after = clean.slice(x.index + x[0].length);
      if (INSTALLMENT_BEFORE_RE.test(before) || INSTALLMENT_AFTER_RE.test(after))
        continue;
      qty = x[1];
      break;
    }
  }
  if (qty) quantity = Math.min(1000, Math.max(1, Number(qty)));

  return { weightGrams, hours, minutes, quantity, links };
}
