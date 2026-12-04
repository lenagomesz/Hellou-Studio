export interface QuoteParams {
  filamentPricePerKg: number;
  powerWatts: number;
  kwhCost: number;
  wearPerHour: number;
  prepMinutes: number;
  laborPerHour: number;
  failurePercent: number;
  minimumPrice: number;
}

export const QUOTE_DEFAULTS: QuoteParams & { markups: readonly number[] } = {
  filamentPricePerKg: 120,
  powerWatts: 220,
  kwhCost: 0.85,
  wearPerHour: 2.5,
  prepMinutes: 15,
  laborPerHour: 10,
  failurePercent: 10,
  minimumPrice: 15,
  markups: [2.0, 2.5, 3.0, 3.5],
};

export type QuoteInput = {
  weightGrams: number;
  hours: number;
  minutes: number;
  quantity?: number;
  overrides?: Partial<QuoteParams>;
};

export type QuoteResult = {
  unitCost: { filament: number; energy: number; wear: number; labor: number; total: number };
  quantity: number;
  options: Array<{ markup: number; unitPrice: number; totalPrice: number }>;
};

export function arredondarPreco(valor: number): number {
  if (valor <= 10) return Math.ceil(valor);
  if (valor <= 30) return Math.ceil(valor * 2) / 2;
  if (valor <= 100) return Math.round(valor);
  return Math.ceil(valor / 5) * 5;
}

export function calculateQuote(input: QuoteInput): QuoteResult | null {
  const p = { ...QUOTE_DEFAULTS, ...input.overrides };
  const weight = input.weightGrams;
  const hours = input.hours + input.minutes / 60;
  const quantity = input.quantity ?? 1;

  if (weight === 0 && hours === 0) return null;

  const filament = (weight / 1000) * p.filamentPricePerKg;
  const energy = (p.powerWatts / 1000) * hours * p.kwhCost;
  const wear = p.wearPerHour * hours;
  const labor = (p.prepMinutes / 60) * p.laborPerHour;
  const total = (filament + energy + wear + labor) * (1 + p.failurePercent / 100);

  const options = QUOTE_DEFAULTS.markups.map((markup) => {
    const unitPrice = arredondarPreco(Math.max(total * markup, p.minimumPrice));
    return { markup, unitPrice, totalPrice: unitPrice * quantity };
  });

  return { unitCost: { filament, energy, wear, labor, total }, quantity, options };
}
