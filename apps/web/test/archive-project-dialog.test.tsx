// @vitest-environment jsdom
import type { Project, Session } from "@codeden/contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const archive = vi.fn(async (_project: Project) => true);
const navigate = vi.fn();
vi.mock("@/lib/project-actions", () => ({ useProjectActions: () => ({ archive }) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouterState: () => "/",
}));

import { ArchiveProjectDialog } from "@/components/shell/sidebar/archive-project-dialog";

const project = { id: "p1", name: "Barn", path: "/farm/barn" } as Project;
const session = (id: string, status: Session["status"]) => ({ id, status }) as Session;

function open(sessions: Session[]) {
  render(
    <ArchiveProjectDialog project={project} sessions={sessions} open onOpenChange={() => {}} />,
  );
}
const archiveButton = () => screen.getByRole("button", { name: "Archive project" });

describe("ArchiveProjectDialog", () => {
  beforeEach(() => {
    archive.mockClear();
    navigate.mockClear();
  });
  afterEach(cleanup);

  it("explains archiving in plain words and archives when nothing is busy", async () => {
    open([session("s1", "idle")]);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Archive Barn?");
    expect(dialog.textContent).toContain("leaves the project list");
    expect(dialog.textContent).toContain("work you haven't saved");
    expect(dialog.textContent).toContain("/farm/barn");
    expect(dialog.textContent).not.toMatch(/worktree|uncommitted/i);
    expect(screen.queryByRole("status")).toBeNull();
    expect((archiveButton() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(archiveButton());
    expect(archive).toHaveBeenCalledWith(project);
  });

  it("blocks archiving while a session is working", async () => {
    open([session("s1", "running"), session("s2", "idle")]);
    const note = await screen.findByRole("status");
    expect(note.textContent).toContain(
      "1 session is still working or waiting to start. Stop it first.",
    );
    expect(note.textContent).not.toContain("hasn't started yet");
    expect((archiveButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(archiveButton());
    expect(archive).not.toHaveBeenCalled();
  });

  it("says how many sessions are busy and hints at a session that hasn't started", async () => {
    open([session("s1", "running"), session("s2", "waiting"), session("s3", "queued")]);
    const note = await screen.findByRole("status");
    expect(note.textContent).toContain(
      "3 sessions are still working or waiting to start. Stop them first.",
    );
    expect(note.textContent).toContain(
      "A session that hasn't started yet has no Stop: archive it instead.",
    );
    expect((archiveButton() as HTMLButtonElement).disabled).toBe(true);
  });
});
