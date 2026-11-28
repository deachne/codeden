import { z } from "zod";
import {
  cleanIdeaText,
  IDEAS_MOVED_LABEL,
  IDEAS_SCOUT_LABEL,
  IDEAS_SOMEDAY_LABEL,
  PARKED_IDEA_TITLE_MAX,
} from "./factory-parked-ideas";

/**
 * Project ideas: the owner's own ideas for a project, kept in the Ideas repository, which the
 * project's PM brings up by itself (`list_project_ideas`, `show_project_ideas`). They are shown on
 * one Inbox card per project, in the look of the parked-ideas card, with **Plan it** (the PM grills
 * the idea with the owner and files an issue only after the owner's yes) and **Not now** (the idea
 * gets the `someday` label). The Ideas repository stays the source of truth: nothing is copied,
 * closed or relabelled except as above.
 */

/** Label an Ideas issue carries when the owner has finished the idea. */
export const IDEAS_DONE_LABEL = "done";

/** Labels that take an idea out of the list. */
export const IDEAS_HIDDEN_LABELS: readonly string[] = [
  IDEAS_MOVED_LABEL,
  IDEAS_DONE_LABEL,
  IDEAS_SOMEDAY_LABEL,
];

/** An open issue of the Ideas repository, as the PM's list reads it. */
export interface IdeasIssue {
  number: number;
  title: string;
  labels: string[];
}

/**
 * The ideas to bring up: those not labelled `moved`, `done` or `someday`, the owner's own (no
 * `scout` label) first, then the scout's, each group by issue number. Labels compare in lowercase.
 */
export function projectIdeas<T extends IdeasIssue>(issues: readonly T[]): T[] {
  const has = (i: T, label: string) => i.labels.some((l) => l.toLowerCase() === label);
  return issues
    .filter((i) => !IDEAS_HIDDEN_LABELS.some((l) => has(i, l)))
    .sort(
      (a, b) =>
        Number(has(a, IDEAS_SCOUT_LABEL)) - Number(has(b, IDEAS_SCOUT_LABEL)) ||
        a.number - b.number,
    );
}

/** The id of a project's one "your ideas" Inbox card. */
export const projectIdeasInboxId = (projectId: string) => `inbox:project-ideas:${projectId}`;

/** Most ideas the card lists with buttons; the PM raises a few at a time, never a wall. */
export const PROJECT_IDEAS_CARD_LISTED = 5;

/** One idea on the card. */
export interface CardIdea {
  number: number;
  title: string;
}

/**
 * The Inbox card for the owner's ideas: "3 of your ideas for Sundog Radio" and one bullet per
 * idea (`- Title [#12]`; callers pass at most {@link PROJECT_IDEAS_CARD_LISTED}). The last line, `shown: 12,15`,
 * lists every idea number ever put on the card, so an idea is never brought up twice.
 */
export function projectIdeasCard(
  projectName: string,
  ideas: readonly CardIdea[],
  shown: readonly number[],
): { title: string; body: string } {
  const n = ideas.length;
  const bullets = ideas.map(
    (i) => `- ${cleanIdeaText(i.title, PARKED_IDEA_TITLE_MAX)} [#${i.number}]`,
  );
  const all = [...new Set([...shown, ...ideas.map((i) => i.number)])].sort((a, b) => a - b);
  return {
    title: `${n} of your ideas for ${projectName}`,
    body: [...bullets, `shown: ${all.join(",")}`].join("\n"),
  };
}

/** What {@link projectIdeasCard} wrote: the ideas on the card and every number ever shown. */
export function parseProjectIdeasCard(body: string | null): {
  ideas: CardIdea[];
  shown: number[];
} {
  const ideas: CardIdea[] = [];
  let shown: number[] = [];
  for (const line of (body ?? "").split("\n")) {
    const bullet = line.match(/^- (.+) \[#(\d+)\]$/);
    if (bullet) {
      ideas.push({ number: Number(bullet[2]), title: bullet[1] as string });
      continue;
    }
    const list = line.match(/^shown: ?([\d,]*)$/);
    if (list) {
      shown = (list[1] ?? "").split(",").filter(Boolean).map(Number);
    }
  }
  return { ideas, shown };
}

/** What `list_project_ideas` returns for each idea. */
export const ProjectIdea = z.object({
  number: z.int().positive(),
  title: z.string(),
  /** True for the owner's own idea, false for one the scout parked. */
  own: z.boolean(),
  /** Already put on the card: don't bring it up again until something changes. */
  shown: z.boolean(),
  url: z.string(),
});
export type ProjectIdea = z.infer<typeof ProjectIdea>;

/** `list_project_ideas`: the ideas, or `unreachable` when GitHub did not answer. */
export const ProjectIdeasResponse = z.object({
  ideas: z.array(ProjectIdea).default([]),
  unreachable: z.boolean().default(false),
});
export type ProjectIdeasResponse = z.infer<typeof ProjectIdeasResponse>;

/** The message the project's PM gets when the owner presses **Plan it** on an idea. */
export function planItBrief(idea: CardIdea, ideasRepo: string, hasGithubRepo: boolean): string {
  const source = `${ideasRepo}#${idea.number}`;
  return [
    `The owner pressed "Plan it" on their idea "${idea.title}" (${source}). This is the owner's own request: plan it with them.`,
    "",
    `1. Read the idea (the issue ${source} in the Ideas repository) and the project's notes, vision and plan.`,
    "2. Grill it with the owner: one question at a time on an `ask_user` card (`wait: false`), each with your recommended answer, until the idea is clear.",
    "3. Write the plan in plain words and show it to the owner. Ask for an explicit yes on the written plan.",
    hasGithubRepo
      ? `4. Only after that yes, file ONE issue in this project with \`create_issue\`: the plan and acceptance criteria, ending with the line \`Idea source: ${source}\` (CodeDen then marks the idea as moved). Never file or start anything before the yes.`
      : "4. This project has no GitHub repository, so keep the agreed plan in the project notes (`update_project_notes`) and tell the owner in one line. Never start anything before the yes.",
    "Don't close, edit or label the idea in the Ideas repository yourself.",
  ].join("\n");
}
