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
  String.raw`(?<![\d.,:])${NUM}\s*(?:horas?|h)(?!\p{L})`,
  "iu",
);
const MINUTES_RE = /(?<![\d.,])(\d+)\s*(?:minutos?|min)(?![\p{L}\d])/iu;
// Clock times ("14:30", "3:20h") and times of day ("às 15h", "depois das
// 18h30") are delivery times, never print time: blanked before reading time.
const CLOCK_RE = /(?<![\d.,:])\d{1,2}:\d{2}(?:\s*(?:horas?|h)(?!\p{L}))?/giu;
const TIME_OF_DAY_RE =
  /(?<!\p{L})(?:às|as|das)\s*\d{1,2}\s*(?:horas?|h)(?!\p{L})(?:\d{1,2}(?![\d\p{L}])|\s*\d{1,2}\s*(?:minutos?|min|m)(?!\p{L}))?/giu;
// What may follow an hours group: "3h20", "3h 20m", "2h e meia", "2h e 30"
const AFTER_HOURS_RES: [RegExp, (m: RegExpExecArray) => number | null][] = [
  [/^\s*(\d{1,2})\s*m(?![\p{L}\d])/u, (m) => Number(m[1])],
  [/^(\d{1,2})(?![\d\p{L}])/u, (m) => Number(m[1])],
  [/^\s*e\s+mei[ao](?!\p{L})/iu, () => 30],
  [
    /^\s*e\s+(\d{1,2})(?:\s*(?:minutos?|min|m)(?!\p{L})|(?!\s*[\p{L}\d]))/iu,
    (m) => {
      const n = Number(m[1]);
      return n >= 1 && n <= 59 ? n : null;
    },
  ],
];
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
  const timeText = clean
    .replace(CLOCK_RE, (s) => " ".repeat(s.length))
    .replace(TIME_OF_DAY_RE, (s) => " ".repeat(s.length));
  const h = HOURS_RE.exec(timeText);
  if (h) {
    hours = toNumber(h[1]);
    const rest = timeText.slice(h.index + h[0].length);
    for (const [re, read] of AFTER_HOURS_RES) {
      const after = re.exec(rest);
      if (!after) continue;
      minutes = read(after);
      break;
    }
  }
  const m = MINUTES_RE.exec(timeText);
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
      // "10 x 5 cm" is a dimension, not a quantity
      if (/^\s*\d/.test(after)) continue;
      qty = x[1];
      break;
    }
  }
  if (qty) quantity = Math.min(1000, Math.max(1, Number(qty)));

  return { weightGrams, hours, minutes, quantity, links };
}
