import type { ItemOf } from "@codeden/contracts";
import { describe, expect, it } from "vitest";
import { undoRisk } from "../src/services/approvals/undo-risk";

function approval(command: string): ItemOf<"approval_request"> {
  return {
    id: "a1",
    kind: "approval_request",
    status: "in_progress",
    requestId: "r1",
    action: "command",
    title: "Run command",
    reason: "Command needs approval",
    command,
    options: ["allow_once", "allow_session", "deny"],
  };
}

// Issue #254: commands that look safe to the verdict but delete or discard work
describe("undo risk misclassifications (#254)", () => {
  it.each([
    "git -C repo clean -fdx",
    "git -C repo rm -rf src",
    "git -C repo branch -D main",
    "git -c core.pager=cat clean -fd",
    "git --git-dir=.git --work-tree=. clean -fd",
    "git --no-pager -C repo rm -rf src",
  ])("'%s' deletes for good", (command) => {
    const result = undoRisk(approval(command), { inWorktree: true });
    expect(result.deletes).toBe(true);
    expect(result.undoable).toBe(false);
  });

  it("'git -C repo checkout -- file' throws away unsaved edits", () => {
    const result = undoRisk(approval("git -C repo checkout -- file"), { inWorktree: true });
    expect(result.undoable).toBe(false);
    expect(result.reason).toBe("throws away unsaved edits to that file");
  });

  it.each([
    "sudo -u root rm -rf dir",
    "env -u VAR rm -rf dir",
    "doas -u root rm -rf dir",
    "sudo -u root git -C repo clean -fd",
    "sudo -uroot rm -rf dir",
    "sudo -Eu root rm -rf dir",
    "sudo --user root rm -rf dir",
    "env -i -u VAR rm -rf dir",
  ])("'%s' is still a deletion", (command) => {
    const result = undoRisk(approval(command), { inWorktree: true });
    expect(result.deletes).toBe(true);
    expect(result.undoable).toBe(false);
  });

  it("a real move into the Trash is still undoable", () => {
    const result = undoRisk(approval("mv file ~/.Trash/file"));
    expect(result.undoable).toBe(true);
    expect(result.deletes).toBe(false);
  });

  it.each(["mv file ~/.Trash/../outside", "mv file ~/.Trash/a/../../outside"])(
    "'%s' escapes the Trash: not undoable",
    (command) => {
      const result = undoRisk(approval(command));
      expect(result.undoable).toBe(false);
    },
  );

  it("'git reset --hard' is not undoable and says it discards unsaved edits", () => {
    const result = undoRisk(approval("git reset --hard"), { inWorktree: true });
    expect(result.undoable).toBe(false);
    expect(result.reason).toMatch(/unsaved|uncommitted/);
  });

  it("a plain 'git reset' (mixed) does not get the hard-reset reason", () => {
    const result = undoRisk(approval("git reset HEAD file"), { inWorktree: true });
    expect(result.reason).toBeUndefined();
  });
});

// Issue #259: stripped git args reach the read-only and local checks; env signal flags take no separate value
describe("undo risk git global options and env signal flags (#259)", () => {
  it("'git -C commit push' pushes to a remote, so it is not local", () => {
    const result = undoRisk(approval("git -C commit push"), { inWorktree: true });
    expect(result.undoable).toBe(false);
  });

  it("'git -C repo status' is read-only", () => {
    const result = undoRisk(approval("git -C repo status"), { inWorktree: true });
    expect(result.deletes).toBe(false);
    expect(result.undoable).toBe(true);
  });

  it.each([
    "env --default-signal rm -rf dir",
    "env --ignore-signal rm -rf dir",
    "env --block-signal rm -rf dir",
  ])("'%s' still sees the deletion", (command) => {
    const result = undoRisk(approval(command), { inWorktree: true });
    expect(result.deletes).toBe(true);
    expect(result.undoable).toBe(false);
  });
});
