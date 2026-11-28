import type { AutomationRun } from "@codeden/contracts";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RunsTable } from "@/components/automations/runs-table";
import { createMockClient } from "@/lib/api/mock";
import { renderWithClient } from "./utils";

const run = (id: string, automationId: string): AutomationRun => ({
  id,
  automationId,
  projectId: "p-storefront",
  status: "failed",
  triggeredBy: "cron",
  startedBy: { kind: "automation", id: automationId },
  purpose: `Purpose of ${id}`,
  workKey: `automation:${id}`,
  scope: { projectId: "p-storefront" },
  progress: null,
  skipReason: null,
  sessionId: null,
  issueNumber: null,
  startedAt: "2026-11-12T08:00:00.000Z",
  finishedAt: "2026-11-12T08:00:01.000Z",
  error: { message: "boom" },
});

describe("runs of a deleted automation", () => {
  it("say 'Deleted automation' without a link, once the automations list has loaded", async () => {
    const client = createMockClient();
    const { automations } = await client.automations.list();
    const live = automations[0]?.automation;
    if (!live) throw new Error("the mock world has no automation");
    vi.spyOn(client.automations, "runs").mockResolvedValue([
      run("r-live", live.id),
      run("r-gone", "gone-automation-id"),
    ]);
    renderWithClient(<RunsTable projectId="p-storefront" />, client, { withRouter: true });

    // Wait for something only the loaded list renders before asserting what is absent.
    expect(await screen.findByText("Deleted automation")).toBeTruthy();
    await screen.findByText(live.name);
    expect(screen.queryByText("gone-automation-id")).toBeNull();
    // The live automation still links to its page; the deleted one has nothing to open.
    const rows = screen.getAllByTestId("run-row");
    expect(rows).toHaveLength(2);
    await waitFor(() => {
      expect(rows[0]?.querySelector("a[href*='automations']")).not.toBeNull();
      expect(rows[1]?.querySelector("a[href*='automations']")).toBeNull();
    });
  });
});
