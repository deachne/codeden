import {
  type CardIdea,
  IDEAS_SCOUT_LABEL,
  IDEAS_SOMEDAY_LABEL,
  ideasProjectLabel,
  PROJECT_IDEAS_CARD_LISTED,
  type Project,
  type ProjectIdea,
  type ProjectIdeasResponse,
  parseProjectIdeasCard,
  planItBrief,
  projectIdeas,
  projectIdeasCard,
  projectIdeasInboxId,
} from "@codeden/contracts";
import { errorMessage, notFound } from "../errors";
import type { FactoryContext } from "./context";
import { IDEAS_REPO_TIMEOUT_MS, withTimeout } from "./existing-ideas";

/**
 * The owner's own ideas for a project, from the Ideas repository, brought up by the project's PM
 * (`list_project_ideas`, `show_project_ideas`) on one Inbox card per project with **Plan it** and
 * **Not now**. The Ideas repository stays the source of truth: the only thing written to it from
 * here is the `someday` label on "Not now". Nothing is filed or built from the card; "Plan it"
 * only starts a grill in the PM, which files an issue after the owner's explicit yes.
 */

const issueUrl = (repo: string, number: number) => `https://github.com/${repo}/issues/${number}`;

/** What the project's card says now: its ideas and every number ever shown. */
function cardOf(ctx: FactoryContext, projectId: string) {
  const item = ctx.inbox.find(projectIdeasInboxId(projectId));
  const { ideas, shown } = parseProjectIdeasCard(item?.body ?? null);
  return { item, open: item?.status === "open" ? item : undefined, ideas, shown };
}

/**
 * The project's ideas that are still open and not set aside, the owner's own first, each with
 * whether the card already showed it. Never throws: when GitHub can't be reached the answer is
 * `unreachable`.
 */
export async function listProjectIdeas(
  ctx: FactoryContext,
  project: Project,
): Promise<ProjectIdeasResponse> {
  const repo = ctx.settings.get().factory.ideasRepo;
  try {
    const issues = await withTimeout(
      ctx.github.listIdeasIssues(repo, ideasProjectLabel(project.name)),
      IDEAS_REPO_TIMEOUT_MS,
    );
    const { shown } = cardOf(ctx, project.id);
    const ideas: ProjectIdea[] = projectIdeas(issues).map((i) => ({
      number: i.number,
      title: i.title,
      own: !i.labels.some((l) => l.toLowerCase() === IDEAS_SCOUT_LABEL),
      shown: shown.includes(i.number),
      url: issueUrl(repo, i.number),
    }));
    return { ideas, unreachable: false };
  } catch (error) {
    ctx.log?.(`factory: project ideas from the Ideas repository: ${errorMessage(error)}`);
    return { ideas: [], unreachable: true };
  }
}

/** Write the card: the given ideas, or close an open card when none are left. */
function writeCard(
  ctx: FactoryContext,
  project: Project,
  ideas: readonly CardIdea[],
  shown: readonly number[],
) {
  const id = projectIdeasInboxId(project.id);
  const { open } = cardOf(ctx, project.id);
  if (ideas.length === 0) {
    if (open) ctx.inbox.close(open, "resolved", null);
    return;
  }
  const now = ctx.now().toISOString();
  ctx.inbox.put({
    ...projectIdeasCard(project.name, ideas, shown),
    id,
    kind: "project_ideas",
    status: "open",
    priority: "low",
    notify: "factory",
    projectId: project.id,
    sessionId: null,
    threadId: null,
    itemId: null,
    requestId: null,
    issue: null,
    pr: null,
    automationRunId: null,
    createdAt: open?.createdAt ?? now,
    updatedAt: now,
    resolvedAt: null,
    resolution: null,
  });
}

/**
 * Put the ideas not shown yet on the project's card (up to {@link PROJECT_IDEAS_CARD_LISTED} at a
 * time, with the ones still waiting on an open card). Raises nothing when there is no new idea.
 */
export async function showProjectIdeas(
  ctx: FactoryContext,
  project: Project,
): Promise<{ raised: number; unreachable: boolean }> {
  const listed = await listProjectIdeas(ctx, project);
  if (listed.unreachable) return { raised: 0, unreachable: true };
  const { open, ideas: onCard, shown } = cardOf(ctx, project.id);
  const fresh = listed.ideas.filter((i) => !i.shown);
  if (fresh.length === 0) return { raised: 0, unreachable: false };
  const waiting = new Set(open ? onCard.map((i) => i.number) : []);
  const room = Math.max(0, PROJECT_IDEAS_CARD_LISTED - waiting.size);
  const add = new Set(fresh.slice(0, room).map((i) => i.number));
  const chosen = listed.ideas
    .filter((i) => waiting.has(i.number) || add.has(i.number))
    .map((i) => ({ number: i.number, title: i.title }));
  if (add.size === 0) return { raised: 0, unreachable: false };
  writeCard(ctx, project, chosen, shown);
  return { raised: add.size, unreachable: false };
}

function ideaOnCard(ctx: FactoryContext, projectId: string, number: number): CardIdea {
  const { open, ideas } = cardOf(ctx, projectId);
  const idea = open ? ideas.find((i) => i.number === number) : undefined;
  if (!idea) throw notFound(`Idea #${number} is not on the card`, "project_idea_not_found");
  return idea;
}

/**
 * **Not now**: label the idea `someday` in the Ideas repository (nothing else) and take it off
 * the card, which closes when it is empty. The label comes first, so a failure leaves the idea on
 * the card to try again.
 */
export async function setProjectIdeaAside(
  ctx: FactoryContext,
  project: Project,
  number: number,
): Promise<void> {
  ideaOnCard(ctx, project.id, number);
  await ctx.github.labelIdeasIssue(ctx.settings.get().factory.ideasRepo, number, [
    IDEAS_SOMEDAY_LABEL,
  ]);
  dropFromCard(ctx, project, number);
}

/**
 * **Plan it**: hand the project's PM the brief that grills the idea with the owner (`send`), then
 * take the idea off the card. Files nothing: the PM files an issue only after the owner's yes.
 */
export async function planProjectIdea(
  ctx: FactoryContext,
  project: Project,
  number: number,
  send: (text: string) => Promise<unknown>,
): Promise<void> {
  const idea = ideaOnCard(ctx, project.id, number);
  const repo = ctx.settings.get().factory.ideasRepo;
  await send(planItBrief(idea, repo, project.kind === "github"));
  dropFromCard(ctx, project, number);
}

function dropFromCard(ctx: FactoryContext, project: Project, number: number) {
  const { ideas, shown } = cardOf(ctx, project.id);
  writeCard(
    ctx,
    project,
    ideas.filter((i) => i.number !== number),
    shown,
  );
}
