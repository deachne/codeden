import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Automation,
  type AutomationRun,
  agentEventToNewEvent,
  PROVIDER_SWITCH_CODE,
  type ProviderInfo,
  type Session,
} from "@codeden/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type RunningServer, startServer } from "../src";
import { sampleSession } from "./helpers";
import { TOKEN, waitUntil } from "./support/harness";
import { removeTree } from "./support/remove-tree";

/**
 * A usage limit hits the session of an automation run, with the services started the way the
 * server starts them (`startServer`: the limit switch, the automations, the factory and the
 * retry service all on the one event store). Only what reaches a provider is scripted: the
 * runner's provider list, the choice of ready providers and the session service's start and
 * handoff.
 */

const T = "t-root";
const RESET = new Date(Date.now() + 3_600_000).toISOString();
const providers = ["claude", "codex"].map(
  (id) => ({ id, displayName: id, models: [], capabilities: {} }) as unknown as ProviderInfo,
);

describe("the services start in the order that lets the limit switch decide first", () => {
  it("starts the limit switch before the automations, the factory and the retry service", () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../src/server.ts"),
      "utf8",
    );
    const at = (call: string) => source.indexOf(`services.${call}.start()`);
    for (const other of ["automations", "factory", "autoRetry"]) {
      expect(at("workerLimitSwitch")).toBeGreaterThan(-1);
      expect(at("workerLimitSwitch")).toBeLessThan(at(other));
    }
  });
});

describe("an automation run whose session hits a usage limit, with the real startup", () => {
  let home: string;
  let server: RunningServer;
  let projectId: string;
  let fallback: boolean;
  let handoff: "moves" | "fails";
  /** While set, the choice of ready providers waits for it. */
  let gate: Promise<void> | null;
  let counter = 0;

  beforeEach(async () => {
    counter = 0;
    fallback = true;
    handoff = "moves";
    gate = null;
    home = mkdtempSync(join(tmpdir(), "codeden-limit-start-"));
    const repo = join(home, "repo");
    mkdirSync(repo);
    const git = (...args: string[]) =>
      execFileSync("git", ["-C", repo, ...args], { stdio: "pipe" });
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    writeFileSync(join(repo, "README.md"), "# test\n");
    git("add", ".");
    git("commit", "-q", "-m", "init");
    server = await startServer({
      port: 0,
      dataDir: join(home, "data"),
      token: TOKEN,
      runner: false,
      secrets: "memory",
      checkSetupOnStart: false,
      userHome: home,
      automations: { rescanMs: 0 },
      // Retries would only fire after the reset; none may be sent during the test.
      autoRetry: { delaysMs: [3_600_000], usageMarginMs: 0 },
    });
    const { project } = await server.services.projects.create({
      source: { type: "local", path: repo },
    });
    projectId = project.id;
    server.services.projects.approvePlan(projectId);
    const { services } = server;
    vi.spyOn(services.runner, "providers").mockImplementation(() => providers);
    vi.spyOn(services.factory, "providerChoices").mockImplementation(async () => {
      await gate;
      return (fallback ? ["claude", "codex"] : []).map((id) => ({ id, runnable: true }) as never);
    });
    vi.spyOn(services.sessions, "start").mockImplementation((async () => ({
      status: "started",
      sessionId: addSession("claude", "running").id,
    })) as never);
    vi.spyOn(services.sessions, "switchProvider").mockImplementation((async () => {
      if (handoff === "fails") throw new Error("the handoff failed");
      return addSession("codex", "starting");
    }) as never);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await server?.close();
    await removeTree(home);
  });

  function addSession(provider: string, status: Session["status"] = "idle"): Session {
    const session: Session = {
      ...sampleSession,
      id: `s${++counter}`,
      projectId,
      provider,
      status,
      branch: "codeden/limit",
      cwd: home,
    };
    server.store.append([{ type: "session.created", sessionId: session.id, payload: { session } }]);
    return server.services.sessionRepo.get(session.id);
  }

  /** The session's first turn runs and fails at its usage limit. */
  function failAtLimit(sessionId: string): void {
    server.store.append(
      [
        { type: "thread.started", thread: { id: T } },
        { type: "turn.started", threadId: T, turnId: `u-${sessionId}` },
        {
          type: "turn.failed",
          threadId: T,
          turnId: `u-${sessionId}`,
          error: { message: "Limit", kind: "usage_limit", retryAt: RESET },
        },
      ].map((e) => agentEventToNewEvent(sessionId, e as never)),
    );
  }

  const define = (action: Automation["action"]) =>
    server.services.automations.definitions.create(
      { name: "Limit test", trigger: { type: "manual" }, action, enabled: true },
      { createdBy: "user" },
    );
  const start = async (action: Automation["action"]): Promise<AutomationRun> => {
    const automation = define(action);
    const res = await server.services.automations.run(
      automation.id,
      { projectId },
      { byPerson: true },
    );
    if (res.status !== "started") throw new Error(`the run didn't start: ${res.status}`);
    return res.run;
  };
  const run = (id: string) => server.services.automations.runs.get(id);
  const retries = () => server.services.autoRetry.pending();
  const standard = { type: "start_session", prompt: "Do it", provider: "claude" } as const;
  const recipe: Automation["action"] = {
    type: "recipe",
    steps: [
      { id: "build", type: "start_session", prompt: "Build it", autonomy: "read_only" },
      { id: "ship", type: "start_session", prompt: "Finish it", autonomy: "read_only" },
    ],
  };

  /** A session's turn runs and completes: it ends idle. */
  function completeTurn(sessionId: string): void {
    const thread = `t-${sessionId}`;
    server.store.append(
      [
        { type: "thread.started", thread: { id: thread } },
        { type: "turn.started", threadId: thread, turnId: "w1" },
        { type: "turn.completed", threadId: thread, turnId: "w1" },
      ].map((e) => agentEventToNewEvent(sessionId, e as never)),
    );
  }
  const holdProviders = () => {
    let release = () => {};
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    return release;
  };
  const noticeOf = (sessionId: string) =>
    server.services.sessionRepo
      .threadPage(sessionId, T, { limit: 50 })
      .items.flatMap((r) => (r.item.kind === "notice" ? [r.item] : []))
      .find((n) => n.code === PROVIDER_SWITCH_CODE);

  it("follows a standard run's work to the new session, whose end then settles the run", async () => {
    const release = holdProviders();
    const started = await start(standard);
    const old = started.sessionId as string;
    failAtLimit(old);
    // While the switch decides, the run waits and the retry service leaves the session be.
    expect(server.services.workerLimitSwitch.isSwitching(old)).toBe(true);
    await new Promise((r) => setImmediate(r));
    expect(run(started.id)).toMatchObject({ status: "running", sessionId: old });
    expect(retries()).toEqual([]);
    release();
    const moved = await waitUntil(() => {
      const r = run(started.id);
      return r.sessionId && r.sessionId !== old ? r : undefined;
    });
    const next = moved.sessionId as string;
    expect(moved.status).toBe("running");
    expect(server.services.sessionRepo.get(next).automationRunId).toBe(started.id);
    expect(server.services.workerLimitSwitch.isSwitching(old)).toBe(false);
    expect(retries()).toEqual([]);
    expect(noticeOf(old)?.data).toMatchObject({
      reason: "usage_limit",
      from: "claude",
      to: "codex",
    });
    // The old session no longer settles the run; the new session's end does.
    completeTurn(next);
    await waitUntil(() => (run(started.id).status === "completed" ? true : undefined));
  });

  it("follows a recipe step's work to the new session, and the recipe goes on from there", async () => {
    const release = holdProviders();
    const started = await start(recipe);
    const old = started.sessionId as string;
    failAtLimit(old);
    expect(server.services.workerLimitSwitch.isSwitching(old)).toBe(true);
    await new Promise((r) => setImmediate(r));
    expect(run(started.id).recipe?.steps[0]).toMatchObject({ status: "running", sessionId: old });
    release();
    const moved = await waitUntil(() => {
      const r = run(started.id);
      return r.recipe?.steps[0]?.sessionId !== old ? r : undefined;
    });
    const next = moved.sessionId as string;
    expect(next).not.toBe(old);
    expect(moved.status).toBe("running");
    expect(moved.recipe?.steps[0]).toMatchObject({ status: "running", sessionId: next });
    expect(retries()).toEqual([]);
    // The new session ends the step, and the recipe starts its next step.
    completeTurn(next);
    const advanced = await waitUntil(() => {
      const r = run(started.id);
      return r.recipe?.steps[0]?.status === "done" && r.recipe.steps[1]?.sessionId ? r : undefined;
    });
    expect(advanced.status).toBe("running");
    expect(advanced.recipe?.steps[1]).toMatchObject({ status: "running" });
  });

  it("settles the run from its session when no provider can take the work", async () => {
    fallback = false;
    const started = await start(standard);
    const old = started.sessionId as string;
    failAtLimit(old);
    await waitUntil(() => (run(started.id).status === "failed" ? true : undefined));
    expect(noticeOf(old)?.data).toMatchObject({ reason: "no_fallback", to: null });
    expect(server.services.workerLimitSwitch.isSwitching(old)).toBe(false);
    // The retry service has the session, as it does without the switch.
    expect(retries()).toEqual([old]);
  });

  it("settles a standard run when the handoff fails and no other event comes", async () => {
    handoff = "fails";
    const started = await start(standard);
    failAtLimit(started.sessionId as string);
    await waitUntil(() => (run(started.id).status === "failed" ? true : undefined));
    expect(server.services.workerLimitSwitch.isSwitching(started.sessionId as string)).toBe(false);
    expect(retries()).toEqual([started.sessionId]);
  });

  it("settles a recipe run when the handoff fails", async () => {
    handoff = "fails";
    const started = await start(recipe);
    failAtLimit(started.sessionId as string);
    await waitUntil(() => (run(started.id).status === "failed" ? true : undefined));
    expect(run(started.id).recipe?.steps[0]?.status).toBe("failed");
  });

  it("leaves the work where it is when the session was busy again by the time it decided", async () => {
    let release = () => {};
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = await start(standard);
    const old = started.sessionId as string;
    failAtLimit(old);
    expect(server.services.workerLimitSwitch.isSwitching(old)).toBe(true);
    // A message to the session starts a new turn while the switch still looks at the providers.
    server.store.append([
      agentEventToNewEvent(old, { type: "turn.started", threadId: T, turnId: "u-again" }),
    ]);
    expect(server.services.sessionRepo.get(old).status).toBe("running");
    release();
    await server.services.workerLimitSwitch.idle();
    expect(server.services.sessions.switchProvider).not.toHaveBeenCalled();
    expect(run(started.id)).toMatchObject({ status: "running", sessionId: old });
  });
});
