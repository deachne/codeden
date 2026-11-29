import { useCallback } from "react";
import { useUsageSettings } from "./api";
import { cueFor, type PriceCue } from "./price-cue";

/**
 * A lookup for the price cue of a model, from the usage settings (your prices over the bundled
 * list). It returns null for every model until the settings have loaded, and for the provider's
 * default (no model id), so a picker never flashes "Not priced" while loading.
 */
export function usePriceCues(): (provider: string, model: string | null) => PriceCue | null {
  const data = useUsageSettings({ staleTime: 60_000 }).data;
  return useCallback(
    (provider, model) =>
      data ? cueFor(provider, model, data.settings.prices, data.bundledPrices) : null,
    [data],
  );
}
