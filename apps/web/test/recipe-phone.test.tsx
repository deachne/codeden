import type { AutomationRun, RecipeStep } from "@codeden/contracts";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ActionKindPicker } from "@/components/automations/action-editor";
import { RunsTable } from "@/components/automations/runs-table";
import { createMockClient } from "@/lib/api/mock";
import { AutomationPage } from "@/routes/automation";
import { renderWithClient } from "./utils";

const run: AutomationRun = {
  id: "r1",
  automationId: "a-sf-security-audit",
  projectId: "p-storefront",
  status: "failed",
  triggeredBy: "cron",
  startedBy: { kind: "automation", id: "a-sf-security-audit" },
  purpose: "Security audit",
  workKey: "automation:r1",
  scope: { projectId: "p-storefront" },
  progress: null,
  skipReason: null,
  sessionId: null,
  issueNumber: null,
  startedAt: "2026-11-12T08:00:00.000Z",
  finishedAt: "2026-11-12T08:00:01.000Z",
  error: { message: "boom" },
};

const steps: RecipeStep[] = [
  { id: "build", type: "start_session", prompt: "Build the feature" },
  { id: "ok", type: "ask_owner", question: "OK to go on?" },
];

type Action = Parameters<typeof ActionKindPicker>[0]["action"];

function PickerHarness({ onAction }: { onAction: (a: Action) => void }) {
  const [action, setAction] = useState<Action>({ type: "recipe", steps });
  onAction(action);
  return <ActionKindPicker action={action} onChange={setAction} />;
}

describe("the recipe editor on a phone", () => {
  it("lets the action choices wrap so none is pushed off a narrow screen", () => {
    renderWithClient(
      <ActionKindPicker action={{ type: "recipe", steps }} onChange={() => undefined} />,
    );
    const group = screen.getByRole("group", { name: "What it does" });
    expect(group.className).toContain("flex-wrap");
    expect(group.className).toContain("max-w-full");
  });

  it("keeps the recipe steps when the action is switched away and back", () => {
    const seen = vi.fn();
    renderWithClient(<PickerHarness onAction={seen} />);
    fireEvent.click(screen.getByRole("button", { name: /Message the PM/ }));
    fireEvent.click(screen.getByRole("button", { name: /A recipe/ }));
    expect(seen.mock.lastCall?.[0]).toMatchObject({ type: "recipe", steps });
  });

  it("says in the page what is missing before Save works, not only in a hover title", async () => {
    renderWithClient(
      <AutomationPage projectId="p-storefront" automationId="a-sf-security-audit" />,
      createMockClient(),
      { withRouter: true },
    );
    const name = await screen.findByDisplayValue("Security audit");
    fireEvent.change(name, { target: { value: "" } });
    const problems = await screen.findByTestId("draft-problems");
    expect(problems.textContent).toContain("Give it a name.");
  });

  it("stacks the runs table below the small-screen breakpoint", async () => {
    const client = createMockClient();
    vi.spyOn(client.automations, "runs").mockResolvedValue([run]);
    renderWithClient(<RunsTable projectId="p-storefront" />, client, { withRouter: true });
    const rows = await waitFor(() => {
      const found = screen.queryAllByTestId("run-row");
      if (found.length === 0) throw new Error("no rows yet");
      return found;
    });
    const row = rows[0] as HTMLElement;
    expect(row.className).toContain("sm:grid-cols-[100px_minmax(0,1fr)_90px_80px_92px]");
    expect(row.className).not.toMatch(/(^| )grid-cols-\[100px/);
  });
});
