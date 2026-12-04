import { describe, expect, it } from "vitest";
import { buildOwnerReplies, clip } from "./whatsapp-bot";

describe("buildOwnerReplies", () => {
  it("returns a summary plus four ready replies for a complete message", () => {
    const out = buildOwnerReplies("42g 3h20");
    expect(out).toHaveLength(5);
    expect(out[0].startsWith("Li: 42 g · 3h20 · 1 unidade")).toBe(true);
    expect(out[0]).toContain("R$ 36");
    for (const reply of out.slice(1)) expect(reply).not.toMatch(/filamento|fatiador|impress/i);
  });

  it("asks for data with the help text", () => {
    const out = buildOwnerReplies("oi tudo bem");
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("42g 3h20");
  });

  it("asks to forward text when the message is media", () => {
    const out = buildOwnerReplies(null);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/texto/i);
  });

  it("includes the license note in the summary when there is a link", () => {
    const out = buildOwnerReplies("https://www.thingiverse.com/thing:1 42g 3h20");
    expect(out[0]).toMatch(/licença/i);
  });

  it("adds the license note to the help text when there is a link without data", () => {
    const out = buildOwnerReplies("https://www.thingiverse.com/thing:1");
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("42g 3h20");
    expect(out[0]).toMatch(/licença/i);
  });

  it("clip cuts to 4000 without leaving a lone surrogate", () => {
    const text = "a".repeat(3999) + "😀" + "b".repeat(100);
    const out = clip(text);
    expect(out.length).toBeLessThanOrEqual(4000);
    const last = out.charCodeAt(out.length - 1);
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    expect(clip("short")).toBe("short");
  });

  it("keeps owner messages within 4000 characters", () => {
    for (const m of [...buildOwnerReplies("42g 3h20"), ...buildOwnerReplies("x"), ...buildOwnerReplies(null)]) {
      expect(m.length).toBeLessThanOrEqual(4000);
    }
  });
});
