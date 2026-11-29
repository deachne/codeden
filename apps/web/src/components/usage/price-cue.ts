import type { ModelPrice } from "@codeden/contracts";

/**
 * A compact, honest price cue for a model, from the same price table the usage reports use
 * (`GET /api/usage/settings`): "$3 / $15 per 1M" (input / output list price per million
 * tokens), or "Not priced" when no price is known: never "$0.00".
 */

export const NOT_PRICED = "Not priced";

/** Model vendors whose `<vendor>/<model>` ids are priced from another provider's table. */
const VENDOR_TABLES: Record<string, string> = { anthropic: "claude", openai: "codex" };

/** Ids can carry a context suffix, e.g. `claude-opus-5[1m]`. */
function normalizeModel(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, "");
}

/**
 * The price for a model, as the server finds it: your overrides first, then the bundled table;
 * within each, an exact id match, else the longest entry the id starts with at a `-` boundary
 * (dated snapshots). A `<vendor>/<model>` id with no price of its own falls back to the vendor's
 * table. Null when nothing matches.
 */
export function findModelPrice(
  provider: string,
  model: string,
  overrides: readonly ModelPrice[],
  bundled: readonly ModelPrice[],
): ModelPrice | null {
  const id = normalizeModel(model);
  for (const list of [overrides, bundled]) {
    const candidates = list.filter((p) => p.provider === provider);
    const exact = candidates.find((p) => normalizeModel(p.model) === id);
    if (exact) return exact;
    let best: ModelPrice | null = null;
    for (const p of candidates) {
      const key = normalizeModel(p.model);
      if (id.startsWith(`${key}-`) && key.length > normalizeModel(best?.model ?? "").length) {
        best = p;
      }
    }
    if (best) return best;
  }
  const slash = model.indexOf("/");
  const vendor = slash > 0 ? VENDOR_TABLES[model.slice(0, slash).toLowerCase()] : undefined;
  if (vendor && vendor !== provider) {
    return findModelPrice(vendor, model.slice(slash + 1), overrides, bundled);
  }
  return null;
}

/** "$3", "$0.1", "$12.5", "$0.075": a price per million tokens without trailing zeros. */
function perMillion(n: number): string {
  return `$${Number(n.toFixed(3))}`;
}

/** A price with nothing to charge (both rates zero) says nothing about cost. */
const isFree = (p: ModelPrice) => p.inputPerMTok === 0 && p.outputPerMTok === 0;

/** "$3 / $15 per 1M" for a price; "Not priced" with none. */
export function priceCue(price: ModelPrice | null): string {
  if (!price || isFree(price)) return NOT_PRICED;
  return `${perMillion(price.inputPerMTok)} / ${perMillion(price.outputPerMTok)} per 1M`;
}

/** The longer wording for a tooltip: "List price per 1M tokens: $3 input, $15 output (checked …)". */
export function priceCueTitle(price: ModelPrice | null): string {
  if (!price || isFree(price))
    return "No price is known for this model, so its cost is not estimated";
  return `List price per 1M tokens: ${perMillion(price.inputPerMTok)} input, ${perMillion(price.outputPerMTok)} output (checked ${price.asOf})`;
}

/** What a picker shows for one model. */
export interface PriceCue {
  text: string;
  title: string;
}

/** The cue for a model, or null for the provider's default (no model id to price). */
export function cueFor(
  provider: string,
  model: string | null,
  overrides: readonly ModelPrice[],
  bundled: readonly ModelPrice[],
): PriceCue | null {
  if (!model) return null;
  const price = findModelPrice(provider, model, overrides, bundled);
  return { text: priceCue(price), title: priceCueTitle(price) };
}
