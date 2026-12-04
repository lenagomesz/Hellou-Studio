import { buildQuote } from "./quote-engine";
import { readLine } from "./quote-format";

const MAX_LENGTH = 4000;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (value: number) => brl.format(value).replace(/ /g, " ");
const markupLabel = (markup: number) => `${new Intl.NumberFormat("pt-BR").format(markup)}×`;

const MEDIA_MESSAGE =
  "Não consigo ler imagem, áudio ou arquivo. Encaminhe o texto do cliente (com peso e tempo do fatiador, ex.: 42g 3h20).";

/** Corta para o limite sem deixar um surrogate alto solto no fim. */
export function clip(text: string): string {
  if (text.length <= MAX_LENGTH) return text;
  const cut = text.slice(0, MAX_LENGTH);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

export function buildOwnerReplies(text: string | null): string[] {
  if (text === null) return [MEDIA_MESSAGE];

  const outcome = buildQuote(text);
  if (outcome.status === "needs_data") {
    return [clip([outcome.helpText, ...outcome.notes].join("\n"))];
  }

  const { quote, input } = outcome;
  const summary = [
    readLine(input),
    ...quote.options.map((o) => {
      const total = quote.quantity > 1 ? ` (${money(o.unitPrice)} por unidade)` : "";
      return `${markupLabel(o.markup)}: ${money(o.totalPrice)}${total}`;
    }),
    ...outcome.notes,
  ].join("\n");

  // As respostas ao cliente nunca são cortadas: uma resposta truncada não pode sair em silêncio.
  return [clip(summary), ...outcome.replies.map((r) => r.text)];
}
