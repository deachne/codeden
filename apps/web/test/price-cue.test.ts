import type { ModelPrice } from "@codeden/contracts";
import { describe, expect, it } from "vitest";
import {
  cueFor,
  findModelPrice,
  NOT_PRICED,
  priceCue,
  priceCueTitle,
} from "@/components/usage/price-cue";

/** The price cue shown beside a model in the pickers (#247). */

const price = (provider: string, model: string, input: number, output: number): ModelPrice => ({
  provider,
  model,
  inputPerMTok: input,
  outputPerMTok: output,
  cacheReadPerMTok: 0,
  cacheWritePerMTok: 0,
  asOf: "2026-05-01",
});

const bundled = [
  price("claude", "claude-sonnet-4-5", 3, 15),
  price("claude", "claude-sonnet", 9, 99),
  price("codex", "gpt-6-luna", 0.1, 0.5),
  price("codex", "gpt-5.4-mini", 0.75, 4.5),
];

describe("findModelPrice", () => {
  it("matches an exact id, a dated snapshot and a context suffix", () => {
    expect(findModelPrice("claude", "claude-sonnet-4-5", [], bundled)?.inputPerMTok).toBe(3);
    expect(findModelPrice("claude", "claude-sonnet-4-5-20250929", [], bundled)?.inputPerMTok).toBe(
      3,
    );
    expect(findModelPrice("claude", "Claude-Sonnet-4-5[1m]", [], bundled)?.inputPerMTok).toBe(3);
  });

  it("lets your own price win over the bundled one", () => {
    const own = [price("claude", "claude-sonnet-4-5", 1, 2)];
    expect(findModelPrice("claude", "claude-sonnet-4-5", own, bundled)?.inputPerMTok).toBe(1);
  });

  it("prices a vendor-prefixed id from the vendor's table, and only for the right provider", () => {
    expect(findModelPrice("opencode", "openai/gpt-6-luna", [], bundled)?.outputPerMTok).toBe(0.5);
    expect(
      findModelPrice("opencode", "anthropic/claude-sonnet-4-5-20250929", [], bundled)?.inputPerMTok,
    ).toBe(3);
    expect(findModelPrice("opencode", "other/gpt-6-luna", [], bundled)).toBeNull();
    expect(findModelPrice("claude", "gpt-6-luna", [], bundled)).toBeNull();
  });

  it("finds nothing for an unknown model or a bare alias", () => {
    expect(findModelPrice("claude", "opus", [], bundled)).toBeNull();
    expect(findModelPrice("claude", "claude-sonne", [], bundled)).toBeNull();
  });
});

describe("priceCue", () => {
  it("shows input and output per million tokens, without trailing zeros", () => {
    expect(priceCue(price("c", "m", 3, 15))).toBe("$3 / $15 per 1M");
    expect(priceCue(price("c", "m", 0.1, 0.5))).toBe("$0.1 / $0.5 per 1M");
    expect(priceCue(price("c", "m", 0.075, 4.5))).toBe("$0.075 / $4.5 per 1M");
    expect(priceCue(price("c", "m", 12.5, 62.5))).toBe("$12.5 / $62.5 per 1M");
  });

  it("says Not priced, never $0.00, with no price or a free one", () => {
    expect(priceCue(null)).toBe(NOT_PRICED);
    expect(priceCue(price("c", "m", 0, 0))).toBe(NOT_PRICED);
    expect(priceCue(null)).not.toContain("$0.00");
    expect(priceCueTitle(price("c", "m", 3, 15))).toBe(
      "List price per 1M tokens: $3 input, $15 output (checked 2026-05-01)",
    );
  });
});

describe("cueFor", () => {
  it("has no cue for the provider's default model", () => {
    expect(cueFor("claude", null, [], bundled)).toBeNull();
  });

  it("is Not priced for a model with no price", () => {
    expect(cueFor("claude", "opus", [], bundled)?.text).toBe(NOT_PRICED);
    expect(cueFor("codex", "gpt-6-luna", [], bundled)?.text).toBe("$0.1 / $0.5 per 1M");
  });
});
