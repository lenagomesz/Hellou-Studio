export const num = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value);

/** Tempo como o dono escreve: 3h20, 1h, 45min. */
export function timeLabel(hours: number, minutes: number) {
  if (hours === 0) return `${num(minutes)}min`;
  if (minutes === 0) return `${num(hours)}h`;
  return `${num(hours)}h${String(minutes).padStart(2, '0')}`;
}

/** Linha "Li: 42 g · 3h20 · 3 unidades" com o que o motor entendeu da mensagem. */
export function readLine(input: { weightGrams: number; hours: number; minutes: number; quantity: number }) {
  const units = input.quantity === 1 ? '1 unidade' : `${input.quantity} unidades`;
  return `Li: ${num(input.weightGrams)} g · ${timeLabel(input.hours, input.minutes)} · ${units}`;
}
