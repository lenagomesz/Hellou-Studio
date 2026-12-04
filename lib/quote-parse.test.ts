import { describe, expect, it } from "vitest";
import { parseQuoteMessage } from "./quote-parse";

describe("parseQuoteMessage", () => {
  it.each([
    ["42g 3h20", 42, 3, 20],
    ["42 g, 3 h 20 min", 42, 3, 20],
    ["42,5g e 3h", 42.5, 3, 0],
    ["1,2kg", 1200, null, null],
    ["45min", null, 0, 45],
    ["2 horas e 30 minutos", null, 2, 30],
    ["3H20", null, 3, 20],
    ["42g\n3h\t20min", 42, 3, 20],
    ["1.200g", 1200, null, null],
    ["1.500 g", 1500, null, null],
    ["1.5g", 1.5, null, null],
    ["1.5kg", 1500, null, null],
    // minutes written with "m" right after an hours group (slicer style)
    ["42g 3h20m", 42, 3, 20],
    ["42g 3h 20m", 42, 3, 20],
    ["42g 1h50m", 42, 1, 50],
    ["42g 1h 50m", 42, 1, 50],
    ["42g 3 h 20 m", 42, 3, 20],
    ["42g 45m", 42, null, null],
    ["42g 1,5h", 42, 1.5, 0],
    ["42g 1.33h", 42, 1.33, 0],
    // time of day / clock patterns are not print time
    ["pode entregar às 15h? 42g 3h20", 42, 3, 20],
    ["entrega às 14h30, 42g 3h20", 42, 3, 20],
    ["entrega às 14h30min, 42g 3h20", 42, 3, 20],
    ["entrega as 9h, 42g 3h20", 42, 3, 20],
    ["até as 18h, 42g 3h20", 42, 3, 20],
    ["ate as 18h, 42g 3h20", 42, 3, 20],
    ["depois das 18h, 42g 3h20", 42, 3, 20],
    ["às 14:30, 42g 3h20", 42, 3, 20],
    ["42g 3:20h", 42, null, null],
    ["42g 03:20", 42, null, null],
    ["42g 14:30", 42, null, null],
    // "e meia" / "e N" after an hours group
    ["42g 2 horas e meia", 42, 2, 30],
    ["42g 2h e 30", 42, 2, 30],
    ["42g 2h e 30 min", 42, 2, 30],
    ["42g 2h e meia", 42, 2, 30],
    ["42g 2h e meio", 42, 2, 30],
    ["42g 3h e 2 unidades", 42, 3, 0],
    ["42g meia hora", 42, null, null],
    // delivery deadlines in days are never print time
    ["42g preciso em 3 dias", 42, null, null],
  ])("reads weight and time from %j", (text, weight, hours, minutes) => {
    const r = parseQuoteMessage(text);
    expect(r.weightGrams).toBe(weight);
    expect(r.hours).toBe(hours);
    expect(r.minutes).toBe(minutes);
  });

  it("ignores false positives", () => {
    const r = parseQuoteMessage("preciso em 3 dias, 20 cm de altura, 10 peças");
    expect(r.weightGrams).toBeNull();
    expect(r.hours).toBeNull();
    expect(r.minutes).toBeNull();
    expect(r.quantity).toBe(10);
  });

  it("does not match words that merely start with a unit letter", () => {
    expect(parseQuoteMessage("5 gatos").weightGrams).toBeNull();
    expect(parseQuoteMessage("10 pecas").weightGrams).toBeNull();
    expect(parseQuoteMessage("10 pecas").quantity).toBe(10);
    expect(parseQuoteMessage("3 horas").hours).toBe(3);
  });

  it.each([
    ["quero 5 unidades", 5],
    ["5x", 5],
    ["sem indicação", 1],
    ["0 unidades", 1],
    ["5000 unidades", 1000],
    ["10 PEÇAS", 10],
    ["R$ 45,00 em 3x", 1],
    ["até 3x sem juros", 1],
    ["3x de R$ 15", 1],
    ["quero 5x", 5],
    ["42g 3h20 quero 3 unidades, pago em 3x", 3],
    ["42g 3h20, tamanho 10 x 5 cm", 1],
    ["42g 3h20, tamanho 10x5 cm", 1],
    ["42g 3h20 quero 5x", 5],
    ["42g 3h e 2 unidades", 2],
  ])("reads quantity from %j", (text, quantity) => {
    expect(parseQuoteMessage(text).quantity).toBe(quantity);
  });

  it.each([
    "(47) 98845-0461",
    "dia 15/12",
    "4G",
    "em 3 dias úteis",
    "5 cm x 3 cm",
    "R$ 80 em 3x",
  ])("keeps reading 42g 3h20 x1 next to %j", (extra) => {
    expect(parseQuoteMessage(`42g 3h20 ${extra}`)).toMatchObject({
      weightGrams: 42,
      hours: 3,
      minutes: 20,
      quantity: 1,
    });
  });

  it("collects links in order", () => {
    const r = parseQuoteMessage(
      "olha https://makerworld.com/pt/models/123 e http://x.com/a",
    );
    expect(r.links).toEqual([
      "https://makerworld.com/pt/models/123",
      "http://x.com/a",
    ]);
    expect(parseQuoteMessage("sem link").links).toEqual([]);
  });

  it("does not read numbers inside links as measures", () => {
    const r = parseQuoteMessage("https://makerworld.com/pt/models/123g");
    expect(r.weightGrams).toBeNull();
    expect(r.links).toEqual(["https://makerworld.com/pt/models/123g"]);
  });

  it("handles empty text", () => {
    expect(parseQuoteMessage("")).toEqual({
      weightGrams: null,
      hours: null,
      minutes: null,
      quantity: 1,
      links: [],
    });
  });
});
