import type { FactoryScorecard, FactoryScorecardRow } from "@codeden/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelPicker } from "@/components/composer/model-picker/model-picker";
import { type AgentsDraft, AgentsTuning } from "@/components/factory/agents-tuning";
import { findTrackRecord, trackRecordText } from "@/components/factory/model-note";
import { mockUsageApi } from "@/components/usage/mock-data";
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

  it("lets the model name shrink so the price cue and row buttons stay on a phone (#253)", async () => {
    renderWithClient(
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
    const option = (await within(picker).findAllByRole("option", { name: /gpt-6\.1-sol/ }))[0];
    // `truncate` only fires when the flex item can shrink, so the label can't be `shrink-0`.
    const label = Array.from(option?.querySelectorAll("span") ?? []).find((s) =>
      s.classList.contains("truncate"),
    );
    expect(label?.textContent).toContain("gpt-6.1-sol");
    expect(label?.classList.contains("shrink-0")).toBe(false);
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

function renderTuning(card: FactoryScorecard, projectId?: string, value: AgentsDraft = draft) {
  const client = createMockClient();
  const get = vi.fn(async () => card);
  client.factory.scorecard = get;
  renderWithClient(<AgentsTuning value={value} onChange={vi.fn()} projectId={projectId} />, client);
  return { get };
}

const FEW = "Last 30 days: not enough runs yet to judge";

describe("trackRecordText", () => {
  it("labels the cost segment when there is no figure for it", () => {
    expect(trackRecordText(row({ merged: 0, firstPass: 0, costPerMergeUsd: null }))).toBe(
      "Last 30 days: 4 finished · 0% merged · — first pass · cost per merge: —",
    );
    expect(
      trackRecordText(row({ costUsd: 0, costPerMergeUsd: 0, estimatedUsd: 0, unpricedTurns: 2 })),
    ).toMatch(/· cost per merge: Not priced$/);
  });
});

describe("a model's track record is its own", () => {
  const card = scorecard(
    [row({ builder: { provider: "codex", model: null }, finished: 10 }), row({ finished: 1 })],
    [],
  );

  it("finds a model's own row, never the provider-default row", () => {
    expect(findTrackRecord(card, "builders", "codex", ["gpt-6.1-sol"])?.finished).toBe(1);
    expect(findTrackRecord(card, "builders", "codex", ["gpt-6-luna"])).toBeUndefined();
    expect(findTrackRecord(card, "builders", "codex", [null])?.finished).toBe(10);
    // An alias matches the full id it ran, but still not the default row.
    expect(findTrackRecord(card, "builders", "codex", ["sol", "gpt-6.1-sol"])?.finished).toBe(1);
  });

  it("shows too few runs for a chosen model, and the default row only for the default", async () => {
    renderTuning(card, "p-app");
    // Builder (model chosen, 1 run) and docs builder (same as builders: no note of its own).
    await waitFor(() =>
      expect(screen.queryAllByTestId("model-note-record").map((r) => r.textContent)).toContain(FEW),
    );
    expect(screen.getAllByTestId("model-note-record")[0]?.textContent).toBe(FEW);
  });

  it("shows the provider-default record when no model is chosen", async () => {
    renderTuning(card, "p-app", { ...draft, builderModel: null, reviewerProvider: "auto" });
    const record = await screen.findByTestId("model-note-record");
    expect(record.textContent).toMatch(/^Last 30 days: 10 finished/);
  });

  it("shows the list price of the provider's default model when no model is chosen (#253)", async () => {
    renderTuning(card, "p-app", { ...draft, builderModel: null, reviewerProvider: "auto" });
    // codex's default model is gpt-6.1-sol, priced at $2 / $10 per 1M.
    const price = await screen.findByTestId("model-note-price");
    expect(price.textContent).toBe("List price: $2 / $10 per 1M");
  });
});

describe("no cue while the prices load or fail", () => {
  const spy = (settings: () => Promise<never>) =>
    vi.spyOn(mockUsageApi, "settings").mockImplementation(settings);

  const pickerWithRows = async () => {
    renderWithClient(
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
    // Rows are on screen, so an absent cue is not just an empty list.
    await within(picker).findAllByRole("option", { name: /gpt-6\.1-sol/ });
    return picker;
  };

  afterEach(() => vi.restoreAllMocks());

  it("shows nothing while the settings are pending", async () => {
    const pending = spy(() => new Promise(() => {}));
    const picker = await pickerWithRows();
    await waitFor(() => expect(pending).toHaveBeenCalled());
    expect(within(picker).queryAllByTestId("model-price")).toHaveLength(0);
    expect(picker.textContent).not.toContain("Not priced");
  });

  it("shows nothing when the settings fail to load", async () => {
    const failing = spy(() => Promise.reject(new Error("offline")));
    const picker = await pickerWithRows();
    await waitFor(() => expect(failing).toHaveBeenCalled());
    expect(within(picker).queryAllByTestId("model-price")).toHaveLength(0);
    expect(picker.textContent).not.toContain("Not priced");
  });

  it("leaves the Agents settings without a price too, but keeps the record", async () => {
    const pending = spy(() => new Promise(() => {}));
    renderTuning(scorecard([row({})], []), "p-app");
    await screen.findAllByTestId("model-note-record");
    expect(pending).toHaveBeenCalled();
    expect(screen.queryAllByTestId("model-note-price")).toHaveLength(0);
  });
});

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
