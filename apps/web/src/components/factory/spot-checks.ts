import {
  type FactorySpotChecks,
  SPOT_CHECK_WINDOW_DAYS,
  type SpotCheckReason,
  type SpotCheckState,
  spotCheckProblemPercent,
} from "@codeden/contracts";

/**
 * Spot-checks as the factory panel and the item page word them (§10.1), in everyday words for an
 * owner who tries the change rather than reads code: why a change was set aside, what a person
 * found, the share in force and the share of checks that found a problem.
 */

/**
 * The Spot-checks card's anchor on the project page: `/projects/<id>#spot-checks` (the inbox's
 * Open spot-checks) opens the page scrolled to the card, open.
 */
export const SPOT_CHECKS_ANCHOR = "spot-checks";

/**
 * Why a merge was set aside, in everyday words: a short badge (`label`) and the reason in a
 * sentence (`title`), for an owner who judges the work by trying it, not by reading code.
 */
export const SPOT_CHECK_REASON: Record<SpotCheckReason, { label: string; title: string }> = {
  sampled: {
    label: "Picked at random",
    title: "Picked at random from the changes that went in by themselves",
  },
  untrusted_author: {
    label: "Outside idea",
    title: "Always checked: the idea came from someone not on your trusted list, and you let it in",
  },
  large_change: {
    label: "Big change",
    title: "Always checked: it was bigger than the factory's size limit and was let through",
  },
};

/** "about 1 in 10" for a share in percent; "every" at 100. */
export function oneIn(percent: number): string {
  if (percent >= 100) return "every";
  return `about 1 in ${Math.max(1, Math.round(100 / Math.max(percent, 1)))}`;
}

/**
 * Why this change is on the list, in one sentence: "Picked at random: the factory sets about 1 in
 * 10 of the changes that went in by themselves aside for you to try." Without the share (the item
 * page), it says "some" instead.
 */
export function spotCheckWhy(reason: SpotCheckReason, percent?: number): string {
  if (reason !== "sampled") return SPOT_CHECK_REASON[reason].title;
  const share = percent && percent > 0 ? oneIn(percent) : "some";
  return `Picked at random: the factory sets ${share} of the changes that went in by themselves aside for you to try`;
}

/** What a person found. */
export const SPOT_CHECK_STATE: Record<SpotCheckState, string> = {
  pending: "Waiting for a look",
  looks_good: "Looks good",
  problem: "Found a problem",
};

/** "About 1 in 10 changes that went in by themselves, plus outside ideas and big changes", or off. */
export function spotCheckShareText(percent: number): string {
  if (percent === 0) return "Off: no change is set aside";
  const share = oneIn(percent);
  return `${share.charAt(0).toUpperCase()}${share.slice(1)} change${percent >= 100 ? "" : "s"} that went in by themselves, plus outside ideas and big changes`;
}

/** "7 changes checked in the last 30 days; a problem found in 1 (14%)". */
export function spotCheckProblemText(s: Pick<FactorySpotChecks, "checked30d" | "problems30d">) {
  const share = spotCheckProblemPercent(s.checked30d, s.problems30d);
  if (share === null) return `Nothing checked in the last ${SPOT_CHECK_WINDOW_DAYS} days`;
  const changes = `${s.checked30d} change${s.checked30d === 1 ? "" : "s"}`;
  return `${changes} checked in the last ${SPOT_CHECK_WINDOW_DAYS} days; a problem found in ${s.problems30d} (${share}%)`;
}

/** The reviewer's verdict in everyday words: "The AI reviewer approved it". */
export const REVIEWER_VERDICT: Record<"approve" | "request_changes" | "reject", string> = {
  approve: "The AI reviewer approved it",
  request_changes: "The AI reviewer asked for changes",
  reject: "The AI reviewer turned it down",
};

/** Whether the panel shows the card: spot-checks are on, or there is something to show. */
export function showSpotChecks(s: FactorySpotChecks): boolean {
  return s.percent > 0 || s.pending.length > 0 || s.recent.length > 0;
}
