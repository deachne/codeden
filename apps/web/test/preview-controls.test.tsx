import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { NO_PREVIEW_MESSAGE, PreviewControls } from "@/components/common/preview-controls";
import { createMockClient } from "@/lib/api/mock";
import { useLayoutStore } from "@/stores/layout";
import { renderWithClient } from "./utils";

/** The "Try the app" buttons: start, open and stop a preview in plain words. */

/** Lets a test switch the pull request the controls are shown for. */
function Harness() {
  const [pr, setPr] = useState(1);
  return (
    <>
      <button type="button" onClick={() => setPr(2)}>
        switch
      </button>
      <PreviewControls projectId="p1" target={{ prNumber: pr }} />
    </>
  );
}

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

  it("opens the Browser tab when Open preview is tapped", async () => {
    useLayoutStore.setState({ rightTab: "files", rightOpen: false, rightSheetOpen: false });
    const client = createMockClient();
    await client.preview.start("p1", { prNumber: 7 });
    renderWithClient(<PreviewControls projectId="p1" target={{ prNumber: 7 }} />, client, {
      withRouter: true,
    });
    fireEvent.click(await screen.findByRole("link", { name: /Open preview/ }));
    const layout = useLayoutStore.getState();
    expect(layout.rightTab).toBe("browser");
    expect(layout.rightSheetOpen).toBe(true);
  });

  it("clears the 'not set up' notice when the target changes", async () => {
    const client = createMockClient();
    client.preview.start = vi.fn(async (_p: string, t: { prNumber?: number }) =>
      t.prNumber === 1
        ? { status: "no_dev_server" as const, message: "x" }
        : { status: "started" as const, sessionId: "s", message: "x" },
    ) as typeof client.preview.start;
    renderWithClient(<Harness />, client, { withRouter: true });
    fireEvent.click(await screen.findByRole("button", { name: /Try the app/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(NO_PREVIEW_MESSAGE));
    fireEvent.click(screen.getByRole("button", { name: "switch" }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("shows Open preview when the start finds the preview already running", async () => {
    const client = createMockClient();
    client.preview.start = vi.fn(async () => ({
      status: "reused" as const,
      sessionId: "mock-preview-x",
      message: "x",
      url: null,
      reachableFrom: "this-computer" as const,
      sessionLink: "/sessions/mock-preview-x",
    }));
    client.preview.status = vi.fn().mockResolvedValueOnce({ status: "none" }).mockResolvedValue({
      status: "running",
      sessionId: "mock-preview-x",
    }) as typeof client.preview.status;
    renderWithClient(<PreviewControls projectId="p1" target={{ prNumber: 7 }} />, client, {
      withRouter: true,
    });
    fireEvent.click(await screen.findByRole("button", { name: /Try the app/ }));
    expect(await screen.findByRole("link", { name: /Open preview/ })).toBeTruthy();
  });

  it("keeps Try the app and shows no notice when the start fails", async () => {
    const client = createMockClient();
    client.preview.start = vi.fn(async () => {
      throw new Error("boom");
    });
    renderWithClient(<PreviewControls projectId="p1" target={{ prNumber: 7 }} />, client, {
      withRouter: true,
    });
    fireEvent.click(await screen.findByRole("button", { name: /Try the app/ }));
    await waitFor(() => expect(client.preview.start).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /Try the app/ })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
