import type { FactoryScorecard, FactoryScorecardRow, ProviderInfo } from "@codeden/contracts";
import { usePriceCues } from "@/components/usage/use-price-cues";
import { useFactoryScorecard } from "@/lib/factory";
import { costPerMerge, firstPassRate, mergeRate } from "./scorecard";

/** Window of the track record shown beside a model choice, in days. */
export const TRACK_RECORD_DAYS = 30;
/** Fewer finished runs than this and the record says there isn't enough to judge. */
export const TRACK_RECORD_MIN_RUNS = 3;

/** Which scorecard list a picker is judged by: who builds, or who reviews. */
export type TrackRecordRole = "builders" | "reviewers";

/**
 * The scorecard row of a provider and model (a null model is the provider's default). A session
 * records the model it ran, which may be the full id behind an alias, so any of `models` matches.
 */
export function findTrackRecord(
  scorecard: FactoryScorecard,
  role: TrackRecordRole,
  provider: string,
  models: readonly (string | null)[],
): FactoryScorecardRow | undefined {
  return scorecard[role].find((row) => {
    const agent = role === "builders" ? row.builder : row.reviewer;
    return agent?.provider === provider && models.includes(agent.model);
  });
}

/**
 * "Last 30 days: 5 finished · 80% merged · 60% first pass · ≈ $4.10 per merge", the same figures
 * and wording as the scorecard; or that there aren't enough runs yet.
 */
export function trackRecordText(row: FactoryScorecardRow | undefined): string {
  if (!row || row.finished < TRACK_RECORD_MIN_RUNS) {
    return `Last ${TRACK_RECORD_DAYS} days: not enough runs yet to judge`;
  }
  const cost = costPerMerge(row);
  return [
    `Last ${TRACK_RECORD_DAYS} days: ${row.finished} finished`,
    `${mergeRate(row)} merged`,
    `${firstPassRate(row)} first pass`,
    cost === "—" || cost === "Not priced" ? `cost per merge: ${cost}` : `${cost} per merge`,
  ].join(" · ");
}

/**
 * Under a model choice: what it costs per million tokens (from the usage settings) and, with a
 * project, how it did over the last 30 days on that project's work. Nothing while either is
 * loading, so a figure never flashes in as "Not priced" or "not enough runs".
 */
export function ModelNote({
  provider,
  model,
  projectId,
  trackRecord,
}: {
  provider: ProviderInfo;
  model: string | null;
  projectId?: string;
  trackRecord?: TrackRecordRole;
}) {
  const priceCue = usePriceCues();
  const scorecard = useFactoryScorecard(
    projectId ?? "",
    TRACK_RECORD_DAYS,
    Boolean(projectId && trackRecord),
  );
  // Aliases ("opus") are priced and matched by the full id they run, when the provider says it.
  const resolved = provider.models.find((m) => m.id === model)?.resolvedId;
  // With no model chosen the provider runs its default one: price that model, though the track
  // record below still matches `null` (the default row) and never the default model's own row.
  const defaultModel = model === null ? provider.models.find((m) => m.isDefault) : undefined;
  const price = priceCue(
    provider.id,
    model === null ? (defaultModel?.resolvedId ?? defaultModel?.id ?? null) : (resolved ?? model),
  );
  const record =
    trackRecord && scorecard.data
      ? trackRecordText(
          // `null` (the provider's default) only matches when no model is chosen.
          findTrackRecord(
            scorecard.data,
            trackRecord,
            provider.id,
            resolved ? [model, resolved] : [model],
          ),
        )
      : null;
  if (!price && !record) return null;
  return (
    <span className="block space-y-0.5" data-testid="model-note">
      {price && (
        <span className="block" title={price.title} data-testid="model-note-price">
          List price: {price.text}
        </span>
      )}
      {record && (
        <span className="block" data-testid="model-note-record">
          {record}
        </span>
      )}
    </span>
  );
}
