import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AutomationRun } from "@codeden/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Database, openDatabase } from "../src/db/client";
import { EventStore } from "../src/events/store";
import { AutomationService } from "../src/services/automations/automation-service";
import { TRIAGE_WAITING_TEXT } from "../src/services/automations/executor";
import { InboxService } from "../src/services/inbox-service";
import { ProjectService } from "../src/services/projects/project-service";
import { SettingsStore } from "../src/settings-store";
import { removeTree } from "./support/remove-tree";

/** #227: after a restart, a triage run of a deleted automation is not tracked as a session run. */
describe("restart with runs of a deleted automation (#227)", () => {
  let dir: string;
  let db: Database;
  let automations: AutomationService;

  const at = "2026-01-01T00:00:00.000Z";
  const save = (id: string, progress: AutomationRun["progress"], automationId: string) =>
    automations.runs.save({
      id,
      automationId,
      projectId: "p1",
      status: "running",
      triggeredBy: "manual",
      startedBy: { kind: "user" },
      purpose: "x",
      workKey: `automation:${id}`,
      scope: { projectId: "p1" },
      progress,
      skipReason: null,
      sessionId: `s-${id}`,
      issueNumber: null,
      startedAt: at,
      finishedAt: null,
      error: null,
    } as AutomationRun);
  const tracked = () =>
    (automations as unknown as { sessionRuns: Map<string, string> }).sessionRuns;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "codeden-deleted-triage-"));
    db = openDatabase(join(dir, "codeden.db"));
    const store = new EventStore(db.db);
    const projects = new ProjectService({
      db: db.db,
      store,
      exec: async () => ({
        code: 0,
        stdout: "",
        stderr: "",
        notFound: false,
        timedOut: false,
        path: null,
      }),
      projectsDir: dir,
    });
    automations = new AutomationService({
      db: db.db,
      store,
      settings: new SettingsStore(join(dir, "settings.json")),
      projects,
      sessions: {} as never,
      repo: {} as never,
      inbox: new InboxService(db.db, store, () => async () => {}),
      orchestration: () => ({}) as never,
      github: {} as never,
      home: join(dir, "home"),
      rescanMs: 0,
      now: () => new Date(at),
    });
  });

  afterEach(async () => {
    automations.stop();
    db.close();
    await removeTree(dir);
  });

  it("leaves a waiting triage run alone but still tracks a deleted session automation's run", () => {
    save("triage", { text: TRIAGE_WAITING_TEXT, at }, "gone-triage");
    save("session", { text: "Working", at }, "gone-session");

    automations.start();

    expect([...tracked().entries()]).toEqual([["s-session", "session"]]);
  });
});
