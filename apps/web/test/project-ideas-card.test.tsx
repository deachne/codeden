import type { InboxItem } from "@codeden/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectIdeasCard } from "@/components/inbox/project-ideas-card";
import { createMockClient } from "@/lib/api/mock";
import { renderWithClient } from "./utils";

/** #232: the owner's ideas for a project on the Inbox, with Plan it and Not now on each idea. */

const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));

afterEach(() => vi.clearAllMocks());

const item: InboxItem = {
  id: "inbox:project-ideas:p-storefront",
  kind: "project_ideas",
  status: "open",
  priority: "low",
  notify: "factory",
  title: "2 of your ideas for Storefront",
  body: "- Show the delivery date on the product page [#41]\n- Let me save a basket for later [#44]\nshown: 41,44",
  projectId: "p-storefront",
  sessionId: null,
  threadId: null,
  itemId: null,
  requestId: null,
  issue: null,
  pr: null,
  automationRunId: null,
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:00:00.000Z",
  resolvedAt: null,
  resolution: null,
};

describe("the project ideas card (#232)", () => {
  it("lists the ideas and sends Plan it and Not now for the idea pressed", async () => {
    const client = createMockClient();
    const plan = vi.spyOn(client.factory, "planProjectIdea");
    const aside = vi.spyOn(client.factory, "setProjectIdeaAside");
    renderWithClient(<ProjectIdeasCard item={item} />, client, { withRouter: true });
    const card = await screen.findByTestId("project-ideas-card");
    expect(within(card).getByText("2 of your ideas for Storefront")).toBeTruthy();
    expect(within(card).getByText(/Show the delivery date/)).toBeTruthy();
    // The footer line that records what was shown stays out of the list.
    expect(within(card).queryByText(/shown:/)).toBeNull();

    fireEvent.click(within(card).getAllByRole("button", { name: "Plan it" })[0] as HTMLElement);
    await waitFor(() => expect(plan).toHaveBeenCalledWith("p-storefront", 41));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    fireEvent.click(within(card).getAllByRole("button", { name: "Not now" })[1] as HTMLElement);
    await waitFor(() => expect(aside).toHaveBeenCalledWith("p-storefront", 44));
  });
});
