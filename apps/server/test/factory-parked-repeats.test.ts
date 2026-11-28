import type { ParkedIdea, Session } from "@codeden/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

/**
 * Reworded repeats (#223): the scout must not park an idea that already exists under other words,
 * and its prompt lists the ideas that exist (stored and in the Ideas repository).
 */

let env: FactoryEnv;
afterEach(() => env?.close());
const s = factorySteps(() => env);

const loop = () => env.factory.data.loopOrNew(env.project.id);
const scout = () => env.repo.get(loop().scout.sessionId as string) as Session;
const idea = (title: string) => ({
  title,
  whyLiked: "It saves you a step every day.",
  whyParked: "Smaller than the three picked this round.",
});
const listed = () => env.factory.data.parkedIdeas(env.project.id);

async function startRound() {
  env = createFactoryEnv({ limits: { maxConcurrentSessions: 4 } });
  s.enable("dark_factory", {
    tuning: { minBacklog: 2, maxIssuesPerRound: 2, discoveryPerRound: 1 },
  });
  await s.tick();
  expect(loop().scout.round).toBeTruthy();
}

describe("reworded repeats", () => {
  it("treats a title that differs by a word ending or filler words as already parked", async () => {
    await startRound();
    const first = env.factory.parkIdea(
      scout(),
      idea("Use plainer words in the archive project dialog"),
    );
    const again = env.factory.parkIdea(scout(), idea("Use plain words in archive project dialog."));
    expect(again).toMatchObject({ id: first.id, duplicate: true });
    expect(listed()).toHaveLength(1);
    // A genuinely different idea still parks.
    expect(
      env.factory.parkIdea(scout(), idea("Use plain words in the delete project dialog")).duplicate,
    ).toBe(false);
    expect(listed()).toHaveLength(2);
  });

  it("also catches a repeat of an idea the owner set aside or is building", async () => {
    await startRound();
    const a = env.factory.parkIdea(scout(), idea("Show what each agent run cost"));
    const b = env.factory.parkIdea(scout(), idea("Warn me before the budget runs out"));
    env.factory.setParkedIdeaAside(env.project.id, a.id);
    await env.factory.buildParkedIdea(env.project.id, b.id);
    expect(env.factory.parkIdea(scout(), idea("Shows what each agent runs costs")).duplicate).toBe(
      true,
    );
    expect(env.factory.parkIdea(scout(), idea("Warn me before budget runs out")).duplicate).toBe(
      true,
    );
    expect(listed()).toHaveLength(2);
    expect(
      listed()
        .map((i: ParkedIdea) => i.status)
        .sort(),
    ).toEqual(["building", "not_now"]);
  });
});

describe("the scout's list of existing ideas", () => {
  const planPrompt = () => env.starts.find((x) => x.workKey === "factory:scout")?.input?.text ?? "";

  async function startWith(opts: { down: boolean }) {
    env = createFactoryEnv({ limits: { maxConcurrentSessions: 4 } });
    // Stored: one set aside ("Not now"). In the Ideas repository: the owner's own open idea and
    // one marked someday, under the project's label ("app").
    env.factory.data.saveParkedIdea({
      id: "11111111-1111-4111-8111-111111111111",
      projectId: env.project.id,
      title: "Use plainer words in the archive project dialog",
      key: "use plainer words in the archive project dialog",
      whyLiked: "x",
      whyParked: "y",
      details: null,
      status: "not_now",
      createdAt: "2026-11-20T10:00:00.000Z",
      updatedAt: "2026-11-20T10:00:00.000Z",
      ideasIssue: null,
      pendingLabels: [],
      pendingComment: null,
      builtIssue: null,
    });
    await env.gh.createIdeasIssue("deachne/ideas", {
      title: "Let me pause every project at once",
      body: "",
      labels: ["app"],
    });
    await env.gh.createIdeasIssue("deachne/ideas", {
      title: "Use plain words in archive project dialog",
      body: "",
      labels: ["app", "someday"],
    });
    await env.gh.createIdeasIssue("deachne/ideas", {
      title: "Another project's idea",
      body: "",
      labels: ["other"],
    });
    env.gh.ideasDown = opts.down;
    s.enable("dark_factory", {
      tuning: { minBacklog: 2, maxIssuesPerRound: 2, discoveryPerRound: 1 },
    });
    await s.tick();
    expect(loop().scout.round).toBeTruthy();
  }

  it("shows stored, set-aside and Ideas-repository titles, once each, with the rule", async () => {
    await startWith({ down: false });
    const text = planPrompt();
    expect(text).toContain(
      '"Use plainer words in the archive project dialog" (the owner said Not now)',
    );
    expect(text).toContain('"Let me pause every project at once" (open in the Ideas repository)');
    expect(text).not.toContain("Another project's idea");
    // The reworded copy of a stored idea is listed once, not twice.
    expect(text).not.toContain('"Use plain words in archive project dialog"');
    expect(text).toMatch(/never bring back one the owner said Not now/i);
    expect(text).toMatch(/never park an idea that means the same/);
  });

  it("falls back to the stored ideas when the Ideas repository can't be reached", async () => {
    await startWith({ down: true });
    const text = planPrompt();
    expect(text).toContain(
      '"Use plainer words in the archive project dialog" (the owner said Not now)',
    );
    expect(text).not.toContain("Let me pause every project at once");
    // Parking still works.
    expect(env.factory.parkIdea(scout(), idea("Something brand new")).duplicate).toBe(false);
  });
});
