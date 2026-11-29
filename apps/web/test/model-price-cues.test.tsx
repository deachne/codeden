import type { FactoryScorecard, FactoryScorecardRow } from "@codeden/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ModelPicker } from "@/components/composer/model-picker/model-picker";
import { type AgentsDraft, AgentsTuning } from "@/components/factory/agents-tuning";
import { createMockClient } from "@/lib/api/mock";
import { providers } from "@/lib/api/mock/fixtures/world";
import { snapshotKey } from "@/lib/queries";
import { renderWithClient } from "./utils";

/** Price cues in the model picker and the factory's agent selectors (#247). */

describe("price cues in the model picker", () => {
  it("shows each model's list price, and Not priced where none is known", async () => {
    const { queryClient } = renderWithClient(
      <ModelPicker
        providers={providers}
        value={{ provider: "codex", model: "gpt-6.1-sol", effort: null }}
        onChange={vi.fn()}
      />,
      createMockClient(),
      { withRouter: true },
    );
    fireEvent.click(await screen.findByRole("button", { name: /^Provider and model/ }));
    const picker = await screen.findByTestId("model-picker");
    await waitFor(() => expect(queryClient.getQueryData(snapshotKey)).toBeTruthy());
    // The price table loads on its own: wait for the first cue before asserting on the rest.
    const cues = await within(picker).findAllByTestId("model-price");
    expect(cues.map((c) => c.textContent)).toContain("$2 / $10 per 1M");
    // Models the table doesn't know say so honestly, never "$0.00".
    expect(cues.some((c) => c.textContent === "Not priced")).toBe(true);
    expect(picker.textContent).not.toContain("$0.00");
  });
});

const draft: AgentsDraft = {
  builderProvider: "codex",
  builderModel: "gpt-6.1-sol",
  builderEffort: null,
  docsBuilderProvider: null,
  docsBuilderModel: null,
  docsBuilderEffort: null,
  reviewerProvider: "codex",
  reviewerModel: "gpt-6.1-sol",
  reviewerFallback: "builder",
};

const row = (patch: Partial<FactoryScorecardRow>): FactoryScorecardRow => ({
  key: "k",
  builder: { provider: "codex", model: "gpt-6.1-sol" },
  reviewer: null,
  finished: 4,
  merged: 3,
  failed: 1,
  firstPass: 2,
  reviseRounds: 3,
  reverted: 0,
  medianMergeMs: 1000,
  costUsd: 12.3,
  costPerMergeUsd: 4.1,
  estimatedUsd: 12.3,
  unpricedTurns: 0,
  apiEquivalent: true,
  spotChecked: 0,
  spotProblems: 0,
  ...patch,
});

const scorecard = (
  builders: FactoryScorecardRow[],
  reviewers: FactoryScorecardRow[],
): FactoryScorecard => ({
  projectId: "p-app",
  days: 30,
  since: "2026-10-15T12:00:00.000Z",
  finished: 0,
  builders,
  reviewers,
  pairs: [],
});

function renderTuning(card: FactoryScorecard, projectId?: string) {
  const client = createMockClient();
  const get = vi.fn(async () => card);
  client.factory.scorecard = get;
  renderWithClient(<AgentsTuning value={draft} onChange={vi.fn()} projectId={projectId} />, client);
  return { get };
}

describe("model notes in the factory's Agents settings", () => {
  it("shows the price and the 30-day record of the chosen builder and reviewer", async () => {
    renderTuning(
      scorecard(
        [row({})],
        [
          row({
            builder: null,
            reviewer: { provider: "codex", model: "gpt-6.1-sol" },
            finished: 1,
          }),
        ],
      ),
      "p-app",
    );
    // The builder has 4 finished runs; the reviewer has too few to judge.
    await waitFor(() =>
      expect(screen.queryAllByTestId("model-note-record").map((r) => r.textContent)).toEqual([
        "Last 30 days: 4 finished · 75% merged · 67% first pass · ≈ $4.10 per merge",
        "Last 30 days: not enough runs yet to judge",
      ]),
    );
    const prices = screen.getAllByTestId("model-note-price");
    expect(prices.every((p) => p.textContent === "List price: $2 / $10 per 1M")).toBe(true);
    // The price also sits beside each model in the list.
    expect(
      within(screen.getByLabelText("Builder model")).getByRole("option", {
        name: /gpt-6\.1-sol · \$2 \/ \$10 per 1M/,
      }),
    ).toBeTruthy();
  });

  it("shows only the price without a project", async () => {
    const { get } = renderTuning(scorecard([], []));
    await screen.findAllByTestId("model-note-price");
    expect(screen.queryByTestId("model-note-record")).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
