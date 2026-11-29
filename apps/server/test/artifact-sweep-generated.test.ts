import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ArtifactService } from "../src/services/artifacts";

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** Write a file (making its folders) and date it `ageMs` ago. */
function aged(path: string, ageMs: number) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "x");
  const at = new Date(Date.now() - ageMs);
  utimesSync(path, at, at);
}

function setup() {
  const home = mkdtempSync(join(tmpdir(), "artsweep-gen-"));
  const artifactsDir = join(home, "artifacts");
  const generatedDir = join(home, "generated");
  mkdirSync(artifactsDir, { recursive: true });
  const rows = { projects: [] as unknown[], sessions: [] as unknown[] };
  const db = {
    select: () => ({
      from: (t: unknown) => {
        const name = (t as Record<symbol, string>)[Symbol.for("drizzle:Name")];
        const q = {
          where: () => q,
          all: () => (name === "projects" ? rows.projects : rows.sessions),
        };
        return q;
      },
    }),
  };
  const svc = new ArtifactService(db as never, {} as never, artifactsDir, generatedDir);
  return { artifactsDir, generatedDir, rows, svc };
}

describe("ArtifactService.sweep: generated images and shared artifacts", () => {
  it("prunes old shared artifacts, stale test output and staging folders, and archived sessions' images", () => {
    const { artifactsDir, generatedDir, rows, svc } = setup();
    aged(join(artifactsDir, "shared", "old", "a.png"), 40 * DAY);
    aged(join(artifactsDir, "shared", "new", "a.png"), 2 * DAY);
    aged(join(generatedDir, "test", "old.png"), 3 * HOUR);
    aged(join(generatedDir, "test", "new.png"), 5 * 60_000);
    aged(join(generatedDir, "s-live", "remote-stale", "a.png"), 3 * HOUR);
    aged(join(generatedDir, "s-live", "remote-fresh", "a.png"), 5 * 60_000);
    aged(join(generatedDir, "s-live", "keep.png"), 40 * DAY);
    aged(join(generatedDir, "s-archived", "a.png"), 40 * DAY);
    aged(join(generatedDir, "s-deleted", "a.png"), 40 * DAY);
    aged(join(generatedDir, "s-recent-deleted", "a.png"), 2 * DAY);
    rows.sessions = [
      { id: "s-live", at: null, projectId: null },
      { id: "s-archived", at: new Date(Date.now() - 40 * DAY).toISOString(), projectId: null },
    ];

    svc.sweep();

    expect(existsSync(join(artifactsDir, "shared", "old"))).toBe(false);
    expect(existsSync(join(artifactsDir, "shared", "new", "a.png"))).toBe(true);
    expect(existsSync(join(generatedDir, "test", "old.png"))).toBe(false);
    expect(existsSync(join(generatedDir, "test", "new.png"))).toBe(true);
    expect(existsSync(join(generatedDir, "s-live", "remote-stale"))).toBe(false);
    expect(existsSync(join(generatedDir, "s-live", "remote-fresh", "a.png"))).toBe(true);
    expect(existsSync(join(generatedDir, "s-live", "keep.png"))).toBe(true);
    expect(existsSync(join(generatedDir, "s-archived"))).toBe(false);
    expect(existsSync(join(generatedDir, "s-deleted"))).toBe(false);
    expect(existsSync(join(generatedDir, "s-recent-deleted", "a.png"))).toBe(true);
  });
});
