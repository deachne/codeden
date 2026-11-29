import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PreviewStatusResult, StartPreviewResult, StopPreviewResult } from "@codeden/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type RunningServer, startServer } from "../src";
import { removeTree } from "./support/remove-tree";

const TOKEN = "d".repeat(64);
let home: string;
let server: RunningServer;
let projectId: string;

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${server.url}/api${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as unknown };
};

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "codeden-preview-routes-"));
  mkdirSync(join(home, "user", "app"), { recursive: true });
  server = await startServer({
    port: 0,
    dataDir: join(home, "data"),
    token: TOKEN,
    runner: false,
    secrets: "memory",
    checkSetupOnStart: false,
    userHome: join(home, "user"),
  });
  const created = await call("POST", "/projects", {
    source: { type: "local", path: join(home, "user", "app") },
  });
  projectId = (created.json as { project: { id: string } }).project.id;
});

afterEach(async () => {
  await server.close();
  await removeTree(home);
});

describe("/api/projects/:id/preview", () => {
  it("answers no_dev_server as a normal result, and starts nothing", async () => {
    const res = await call("POST", `/projects/${projectId}/preview`, { branch: "feat/x" });
    expect(res.status).toBe(200);
    expect(StartPreviewResult.parse(res.json).status).toBe("no_dev_server");
    const status = await call("GET", `/projects/${projectId}/preview?branch=feat%2Fx`);
    expect(PreviewStatusResult.parse(status.json)).toEqual({ status: "none" });
  });

  it("says none when stopping a preview that isn't running", async () => {
    const res = await call("DELETE", `/projects/${projectId}/preview?branch=feat%2Fx`);
    expect(res.status).toBe(200);
    expect(StopPreviewResult.parse(res.json).status).toBe("none");
  });

  it("refuses a request without a target, and an unknown project", async () => {
    expect((await call("POST", `/projects/${projectId}/preview`, {})).status).toBe(400);
    expect((await call("GET", `/projects/${projectId}/preview`)).status).toBe(400);
    expect((await call("DELETE", `/projects/${projectId}/preview?prNumber=0`)).status).toBe(400);
    expect((await call("GET", "/projects/nope/preview?prNumber=3")).status).toBe(404);
  });
});
