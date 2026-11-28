import {
  type ExistingIdea,
  type ExistingIdeaState,
  IDEAS_MOVED_LABEL,
  IDEAS_SOMEDAY_LABEL,
  ideasProjectLabel,
  type Project,
  parkedIdeaKey,
  parkedIdeaLooseKey,
} from "@codeden/contracts";
import { errorMessage } from "../errors";
import type { FactoryContext } from "./context";

/** Most ideas the scout's prompt lists; the stored ones come first, then the owner's own. */
export const EXISTING_IDEAS_MAX = 80;

/** How long the scout's round waits for the Ideas repository before using the stored list. */
export const IDEAS_REPO_TIMEOUT_MS = 8_000;

/** The key two titles share when they mean the same: loose, or the exact one for all-filler titles. */
export function sameIdeaKey(title: string): string {
  return parkedIdeaLooseKey(title) || parkedIdeaKey(title);
}

/**
 * Ideas that already exist for the project, so the scout does not park them again under other
 * words: every stored parked idea (parked, set aside with "Not now", being built) and, when GitHub
 * answers, the open issues in the owner's Ideas repository that carry the project's label (the
 * owner's own and the scout's). Titles only. Never throws: when the Ideas repository can't be
 * reached the stored ideas are the list.
 */
export async function existingIdeas(
  ctx: FactoryContext,
  project: Project,
): Promise<ExistingIdea[]> {
  const out = new Map<string, ExistingIdea>();
  const add = (title: string, state: ExistingIdeaState) => {
    const key = sameIdeaKey(title);
    if (key && !out.has(key)) out.set(key, { title, state });
  };
  const STATE = { parked: "parked", not_now: "set_aside", building: "building" } as const;
  for (const idea of ctx.store.parkedIdeas(project.id)) add(idea.title, STATE[idea.status]);
  try {
    const repo = ctx.settings.get().factory.ideasRepo;
    const issues = await withTimeout(
      ctx.github.listIdeasIssues(repo, ideasProjectLabel(project.name)),
      IDEAS_REPO_TIMEOUT_MS,
    );
    for (const issue of issues) {
      add(
        issue.title,
        issue.labels.includes(IDEAS_SOMEDAY_LABEL)
          ? "set_aside"
          : issue.labels.includes(IDEAS_MOVED_LABEL)
            ? "building"
            : "open",
      );
    }
  } catch (error) {
    ctx.log?.(`factory: scout ideas list from the Ideas repository: ${errorMessage(error)}`);
  }
  return [...out.values()].slice(0, EXISTING_IDEAS_MAX);
}

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
