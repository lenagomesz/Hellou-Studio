import { describe, it, expect } from 'vitest';
import { arredondarPreco, calculateQuote } from './quote-pricing';

describe('arredondarPreco', () => {
  it('arredonda por faixa', () => {
    expect(arredondarPreco(8.2)).toBe(9);
    expect(arredondarPreco(12.1)).toBe(12.5);
    expect(arredondarPreco(55.4)).toBe(55);
    expect(arredondarPreco(101)).toBe(105);
  });
});

describe('calculateQuote', () => {
  it('calcula custo e preços para 42 g em 3h20', () => {
    const r = calculateQuote({ weightGrams: 42, hours: 3, minutes: 20 })!;
    expect(r.unitCost.total).toBeCloseTo(18.1463, 4);
    expect(r.options.map((o) => o.unitPrice)).toEqual([36, 45, 54, 64]);
  });

  it('calcula peça grande', () => {
    const r = calculateQuote({ weightGrams: 300, hours: 12, minutes: 0 })!;
    expect(r.options.map((o) => o.unitPrice)).toEqual([160, 195, 235, 275]);
  });

  it('aplica o preço mínimo em peça minúscula', () => {
    const r = calculateQuote({ weightGrams: 1, hours: 0, minutes: 6 })!;
    expect(r.options.map((o) => o.unitPrice)).toEqual([15, 15, 15, 15]);
  });

  it('multiplica pela quantidade, padrão 1', () => {
    const r = calculateQuote({ weightGrams: 42, hours: 3, minutes: 20, quantity: 5 })!;
    expect(r.quantity).toBe(5);
    r.options.forEach((o) => expect(o.totalPrice).toBe(o.unitPrice * 5));
    const r1 = calculateQuote({ weightGrams: 42, hours: 3, minutes: 20 })!;
    expect(r1.quantity).toBe(1);
    r1.options.forEach((o) => expect(o.totalPrice).toBe(o.unitPrice));
  });

  it('retorna null sem peso e tempo', () => {
    expect(calculateQuote({ weightGrams: 0, hours: 0, minutes: 0 })).toBeNull();
  });

  it('respeita overrides', () => {
    const r = calculateQuote({
      weightGrams: 42,
      hours: 3,
      minutes: 20,
      overrides: { filamentPricePerKg: 200 },
    })!;
    expect(r.unitCost.filament).toBeCloseTo(8.4, 5);
  });
});
