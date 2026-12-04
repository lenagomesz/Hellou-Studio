import { DEFAULT_PRODUCTION_LEAD_TIME } from "./production";
import { parseQuoteMessage } from "./quote-parse";
import { calculateQuote, type QuoteResult } from "./quote-pricing";

export type QuoteOutcome =
  | {
      status: "ok";
      quote: QuoteResult;
      replies: Array<{ markup: number; text: string }>;
      notes: string[];
      hasLink: boolean;
      input: { weightGrams: number; hours: number; minutes: number; quantity: number };
    }
  | {
      status: "needs_data";
      missing: Array<"weight" | "time">;
      outOfRange: boolean;
      helpText: string;
      notes: string[];
      hasLink: boolean;
    };

const MIN_WEIGHT_G = 1;
const MAX_WEIGHT_G = 5000;
const MIN_TOTAL_MIN = 1;
const MAX_TOTAL_MIN = 12000;

const LICENSE_NOTE =
  "Link informado: confira a licença comercial do modelo antes de confirmar o pedido.";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function buildCustomerReply(unitPrice: number, totalPrice: number, quantity: number): string {
  const price =
    quantity > 1
      ? `${brl.format(unitPrice)} por unidade, ${brl.format(totalPrice)} no total pelas ${quantity} unidades`
      : brl.format(unitPrice);
  return [
    "Olá! Tudo bem?",
    `O valor fica em ${price}.`,
    `O prazo de produção é ${DEFAULT_PRODUCTION_LEAD_TIME}, com frete calculado à parte.`,
    "Posso confirmar o seu pedido?",
  ].join(" ");
}

export function buildQuote(message: string): QuoteOutcome {
  const parsed = parseQuoteMessage(message);
  const hasLink = parsed.links.length > 0;
  const hasWeight = parsed.weightGrams !== null;
  const hasTime = parsed.hours !== null || parsed.minutes !== null;
  const hours = parsed.hours ?? 0;
  const minutes = parsed.minutes ?? 0;
  const totalMinutes = hours * 60 + minutes;

  const missing: Array<"weight" | "time"> = [];
  if (!hasWeight) missing.push("weight");
  if (!hasTime) missing.push("time");

  const outOfRange =
    (hasWeight && (parsed.weightGrams! < MIN_WEIGHT_G || parsed.weightGrams! > MAX_WEIGHT_G)) ||
    (hasTime && (totalMinutes < MIN_TOTAL_MIN || totalMinutes > MAX_TOTAL_MIN));

  if (missing.length > 0 || outOfRange) {
    const notes = hasLink ? [LICENSE_NOTE] : [];
    const helpText = outOfRange
      ? "Os valores de peso ou tempo parecem fora do normal (peso de 1 a 5000 g, tempo de 1 min a 200 h). Confira e envie de novo, por exemplo: 42g 3h20."
      : hasLink
        ? "Abra o link no fatiador e me passe o peso e tempo do fatiador, por exemplo: 42g 3h20."
        : "Faltam dados: envie o peso e tempo do fatiador, por exemplo: 42g 3h20.";
    return { status: "needs_data", missing, outOfRange, helpText, notes, hasLink };
  }

  const weightGrams = parsed.weightGrams as number;
  const quote = calculateQuote({ weightGrams, hours, minutes, quantity: parsed.quantity });
  if (!quote) {
    return {
      status: "needs_data",
      missing: [],
      outOfRange: true,
      helpText: "Não consegui calcular com esses valores. Confira e envie de novo, por exemplo: 42g 3h20.",
      notes: hasLink ? [LICENSE_NOTE] : [],
      hasLink,
    };
  }

  return {
    status: "ok",
    quote,
    replies: quote.options.map((o) => ({
      markup: o.markup,
      text: buildCustomerReply(o.unitPrice, o.totalPrice, quote.quantity),
    })),
    notes: hasLink ? [LICENSE_NOTE] : [],
    hasLink,
    input: { weightGrams, hours, minutes, quantity: quote.quantity },
  };
}
