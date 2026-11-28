import { parseProjectIdeasCard, projectIdeasInboxId } from "@codeden/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { ServiceError } from "../src/services/errors";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";

/**
 * The owner's own ideas for a project (#232): the PM reads them from the Ideas repository,
 * puts the new ones on one Inbox card, and "Not now" / "Plan it" act on the card. The test
 * project is named `app`, so its Ideas label is `app`.
 */

let env: FactoryEnv;
afterEach(() => env?.close());

let next = 100;
function idea(title: string, labels: string[] = []) {
  env.gh.ideas.push({
    repo: "deachne/ideas",
    number: next++,
    title,
    body: "",
    labels: ["app", ...labels],
    comments: [],
  });
  return next - 1;
}
const card = () => env.inbox.find(projectIdeasInboxId(env.project.id));

describe("project ideas", () => {
  it("lists the owner's open ideas first and leaves out moved, done and someday", async () => {
    env = createFactoryEnv();
    const scouts = idea("Scout idea", ["scout"]);
    const own = idea("Show the cost of each run");
    idea("Already moved", ["moved"]);
    idea("Finished", ["done"]);
    idea("Later", ["someday"]);
    env.gh.ideas.push({
      repo: "deachne/ideas",
      number: 1,
      title: "Another project's idea",
      body: "",
      labels: ["other"],
      comments: [],
    });
    const res = await env.factory.listProjectIdeas(env.project.id);
    expect(res.unreachable).toBe(false);
    expect(res.ideas.map((i) => [i.number, i.own, i.shown])).toEqual([
      [own, true, false],
      [scouts, false, false],
    ]);
  });

  it("says unreachable instead of throwing when GitHub does not answer", async () => {
    env = createFactoryEnv();
    env.gh.ideasDown = true;
    expect(await env.factory.listProjectIdeas(env.project.id)).toEqual({
      ideas: [],
      unreachable: true,
    });
    expect(await env.factory.showProjectIdeas(env.project.id)).toEqual({
      raised: 0,
      unreachable: true,
    });
    expect(card()).toBeUndefined();
  });

  it("raises one card for the new ideas and never shows an idea twice", async () => {
    env = createFactoryEnv();
    const a = idea("First idea");
    const b = idea("Second idea");
    expect((await env.factory.showProjectIdeas(env.project.id)).raised).toBe(2);
    expect(card()).toMatchObject({
      kind: "project_ideas",
      status: "open",
      title: "2 of your ideas for app",
    });
    expect(parseProjectIdeasCard(card()?.body ?? null)).toEqual({
      ideas: [
        { number: a, title: "First idea" },
        { number: b, title: "Second idea" },
      ],
      shown: [a, b],
    });
    // Shown already: the list says so and nothing more is raised.
    expect((await env.factory.listProjectIdeas(env.project.id)).ideas.every((i) => i.shown)).toBe(
      true,
    );
    expect((await env.factory.showProjectIdeas(env.project.id)).raised).toBe(0);
    // A dismissed card stays dismissed until a new idea appears, and the old ones don't come back.
    await env.inbox.resolve(projectIdeasInboxId(env.project.id), { status: "dismissed" });
    expect((await env.factory.showProjectIdeas(env.project.id)).raised).toBe(0);
    const c = idea("Third idea");
    expect((await env.factory.showProjectIdeas(env.project.id)).raised).toBe(1);
    expect(card()).toMatchObject({ status: "open", title: "1 of your ideas for app" });
    expect(parseProjectIdeasCard(card()?.body ?? null)).toMatchObject({
      ideas: [{ number: c }],
      shown: [a, b, c],
    });
  });

  it("puts at most five ideas on a card and brings the rest up later", async () => {
    env = createFactoryEnv();
    for (let i = 0; i < 7; i++) idea(`Idea ${i}`);
    expect((await env.factory.showProjectIdeas(env.project.id)).raised).toBe(5);
    const first = parseProjectIdeasCard(card()?.body ?? null);
    expect(first.ideas).toHaveLength(5);
    const left = (await env.factory.listProjectIdeas(env.project.id)).ideas.filter((i) => !i.shown);
    expect(left).toHaveLength(2);
  });

  it("Not now labels the idea someday, drops it from the card and closes an empty card", async () => {
    env = createFactoryEnv();
    const a = idea("First idea");
    const b = idea("Second idea");
    await env.factory.showProjectIdeas(env.project.id);
    await env.factory.setProjectIdeaAside(env.project.id, a);
    expect(env.gh.ideas.find((i) => i.number === a)?.labels).toEqual(["app", "someday"]);
    // Nothing else is written to the idea.
    expect(env.gh.ideas.find((i) => i.number === a)?.comments).toEqual([]);
    expect(parseProjectIdeasCard(card()?.body ?? null).ideas.map((i) => i.number)).toEqual([b]);
    await env.factory.setProjectIdeaAside(env.project.id, b);
    expect(card()?.status).toBe("resolved");
    // It is gone from the list too.
    expect((await env.factory.listProjectIdeas(env.project.id)).ideas).toEqual([]);
  });

  it("Plan it sends the PM a grill brief with the idea source, files nothing and leaves the card", async () => {
    env = createFactoryEnv();
    const a = idea("First idea");
    await env.factory.showProjectIdeas(env.project.id);
    const sent: string[] = [];
    await env.factory.planProjectIdea(env.project.id, a, async (text) => {
      sent.push(text);
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(`Idea source: deachne/ideas#${a}`);
    expect(sent[0]).toContain("explicit yes");
    expect(env.gh.ideas.find((i) => i.number === a)?.labels).toEqual(["app"]);
    expect(card()?.status).toBe("resolved");
  });

  it("keeps the idea on the card when the PM can't be reached, and refuses an idea not on the card", async () => {
    env = createFactoryEnv();
    const a = idea("First idea");
    await env.factory.showProjectIdeas(env.project.id);
    await expect(
      env.factory.planProjectIdea(env.project.id, a, async () => {
        throw new Error("no PM");
      }),
    ).rejects.toThrow("no PM");
    expect(card()?.status).toBe("open");
    const err = await env.factory.setProjectIdeaAside(env.project.id, 999).catch((e) => e);
    expect((err as ServiceError).code).toBe("project_idea_not_found");
  });
});
