import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError } from "../src/errors";
import { emptyTrash, trashDir, trashedAtOf } from "../src/workspace/trash";
import { removeDir, tempDir } from "./helpers";

const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
const DAY = 24 * 60 * 60_000;
const entryName = (ageDays: number) =>
  `demo-ab12cd-${(NOW - ageDays * DAY).toString(36).padStart(8, "0")}x1y2`;

const homes: string[] = [];
beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
afterEach(() => {
  vi.useRealTimers();
  for (const home of homes.splice(0)) removeDir(home);
});

async function run(names: string[]) {
  const home = tempDir("codeden-home-");
  homes.push(home);
  for (const name of names) mkdirSync(join(trashDir(home), name), { recursive: true });
  const lines: string[] = [];
  await emptyTrash(home, {
    log: (m) => lines.push(m),
    remove: async () => {
      throw new CommandError("worktree_in_use", "A file in the worktree is in use (a.exe).");
    },
  });
  return lines;
}

describe("trash folders that stay locked", () => {
  it("dates an entry from its name, and not a name that isn't CodeDen's", () => {
    expect(trashedAtOf(entryName(8))).toBe(
      Number.parseInt((NOW - 8 * DAY).toString(36).slice(0, 8), 36),
    );
    expect(trashedAtOf("random-folder")).toBeNull();
  });

  it("says how long a folder has been stuck once it is a week old", async () => {
    const lines = await run([entryName(8)]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("A file in the worktree is in use (a.exe).");
    expect(lines[1]).toContain(entryName(8));
    expect(lines[1]).toContain("stuck for 8 days");
    expect(lines[1]).toContain("A file in the worktree is in use (a.exe).");
  });

  it("logs only the plain failure for a young folder", async () => {
    const lines = await run([entryName(1)]);
    expect(lines).toHaveLength(1);
    expect(lines.join("\n")).not.toContain("stuck for");
  });

  it("never gives a name it can't date the stuck line, and never throws", async () => {
    const lines = await run(["not-a-trash-stamp"]);
    expect(lines).toHaveLength(1);
    expect(lines.join("\n")).not.toContain("stuck for");
  });

  it("logs nothing when the folder is deleted", async () => {
    const home = tempDir("codeden-home-");
    homes.push(home);
    mkdirSync(join(trashDir(home), entryName(30)), { recursive: true });
    const lines: string[] = [];
    await emptyTrash(home, { log: (m) => lines.push(m), remove: async () => undefined });
    expect(lines).toEqual([]);
  });
});
