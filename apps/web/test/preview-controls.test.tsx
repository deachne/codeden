import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NO_PREVIEW_MESSAGE, PreviewControls } from "@/components/common/preview-controls";
import { createMockClient } from "@/lib/api/mock";
import { renderWithClient } from "./utils";

/** The "Try the app" buttons: start, open and stop a preview in plain words. */

describe("PreviewControls", () => {
  it("starts the app, then offers Open preview and Stop preview", async () => {
    const client = createMockClient();
    renderWithClient(<PreviewControls projectId="p1" target={{ prNumber: 7 }} />, client, {
      withRouter: true,
    });
    fireEvent.click(await screen.findByRole("button", { name: /Try the app/ }));
    const open = await screen.findByRole("link", { name: /Open preview/ });
    expect(open.getAttribute("href")).toMatch(/^\/sessions\/mock-preview-/);
    expect(screen.queryByRole("button", { name: /Try the app/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Stop preview/ }));
    expect(await screen.findByRole("button", { name: /Try the app/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Open preview/ })).toBeNull();
  });

  it("shows a preview that is already running when it is first shown", async () => {
    const client = createMockClient();
    await client.preview.start("p1", { prNumber: 7 });
    renderWithClient(<PreviewControls projectId="p1" target={{ prNumber: 7 }} />, client, {
      withRouter: true,
    });
    expect(await screen.findByRole("link", { name: /Open preview/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Stop preview/ })).toBeTruthy();
  });

  it("says in plain words that the project can't start an app yet", async () => {
    const client = createMockClient();
    const start = vi.fn(async () => ({
      status: "no_dev_server" as const,
      message: "Set a devServer in .codeden/project.json so the app can be started.",
    }));
    client.preview.start = start;
    renderWithClient(<PreviewControls projectId="p1" target={{ branch: "main" }} />, client, {
      withRouter: true,
    });
    fireEvent.click(await screen.findByRole("button", { name: /Try the app/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(NO_PREVIEW_MESSAGE));
    // The agent-facing text never reaches the owner.
    expect(screen.queryByText(/devServer/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Open preview/ })).toBeNull();
    expect(start).toHaveBeenCalledWith("p1", { branch: "main" });
  });
});
