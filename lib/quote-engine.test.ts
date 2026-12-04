import { describe, expect, it } from "vitest";
import { DEFAULT_PRODUCTION_LEAD_TIME } from "./production";
import { buildQuote } from "./quote-engine";

const norm = (s: string) => s.replace(/\s/g, " ");

describe("buildQuote", () => {
  it("builds options and customer replies for complete data", () => {
    const r = buildQuote("42g 3h20");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.quote.options.map((o) => o.unitPrice)).toEqual([36, 45, 54, 64]);
    expect(r.replies).toHaveLength(4);
    const mid = r.replies.find((x) => x.markup === 2.5)!;
    expect(norm(mid.text)).toContain("R$ 45,00");
    for (const reply of r.replies) {
      expect(reply.text).toContain(DEFAULT_PRODUCTION_LEAD_TIME);
      expect(reply.text).toContain("frete calculado à parte");
      expect(reply.text).not.toMatch(/filamento|fatiador|impress|3D|resina/i);
    }
    expect(r.hasLink).toBe(false);
    expect(r.notes.join(" ")).not.toMatch(/licen/i);
  });

  it("mentions unit price and total for quantity > 1", () => {
    const r = buildQuote("42g 3h20 quero 3 unidades");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const text = norm(r.replies.find((x) => x.markup === 2.5)!.text);
    expect(text).toContain("R$ 45,00");
    expect(text).toContain("por unidade");
    expect(text).toContain("R$ 135,00");
  });

  it("asks for data when only a link is given", () => {
    const r = buildQuote("https://makerworld.com/pt/models/1");
    expect(r.status).toBe("needs_data");
    if (r.status !== "needs_data") return;
    expect(r.missing).toEqual(["weight", "time"]);
    expect(r.hasLink).toBe(true);
    expect(r.outOfRange).toBe(false);
    expect(r.helpText).toContain("peso e tempo do fatiador");
    expect(r.notes.join(" ")).toMatch(/licença comercial/i);
  });

  it("adds license reminder when complete data comes with a link", () => {
    const r = buildQuote("https://makerworld.com/pt/models/1 42g 3h20");
    expect(r.status).toBe("ok");
    expect(r.notes.join(" ")).toMatch(/licença comercial/i);
  });

  it("reports missing time", () => {
    const r = buildQuote("42g");
    expect(r.status).toBe("needs_data");
    if (r.status !== "needs_data") return;
    expect(r.missing).toEqual(["time"]);
    expect(r.outOfRange).toBe(false);
  });

  it.each(["0g 2h", "99999g 2h", "10g 1000h"])("rejects absurd values: %s", (msg) => {
    const r = buildQuote(msg);
    expect(r.status).toBe("needs_data");
    if (r.status !== "needs_data") return;
    expect(r.outOfRange).toBe(true);
    expect(r).not.toHaveProperty("quote");
  });
});
