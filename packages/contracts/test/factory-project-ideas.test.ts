import { describe, expect, it } from "vitest";
import {
  InboxItemKind,
  inboxCountsAsWaiting,
  parseProjectIdeasCard,
  planItBrief,
  projectIdeas,
  projectIdeasCard,
} from "../src";

const issue = (number: number, labels: string[] = []) => ({
  number,
  title: `Idea ${number}`,
  labels: ["app", ...labels],
});

describe("project ideas", () => {
  it("drops moved, done and someday and lists the owner's own first", () => {
    const list = projectIdeas([
      issue(1, ["scout"]),
      issue(2),
      issue(3, ["moved"]),
      issue(4, ["Done"]),
      issue(5, ["someday"]),
      issue(6, ["scout", "feature"]),
      issue(7, ["enhancement"]),
    ]);
    expect(list.map((i) => i.number)).toEqual([2, 7, 1, 6]);
  });

  it("keeps an idea whose only extra label is something else, and an empty list stays empty", () => {
    expect(projectIdeas([issue(9, ["idea"])]).map((i) => i.number)).toEqual([9]);
    expect(projectIdeas([])).toEqual([]);
  });

  it("round-trips the card body, keeping every number ever shown", () => {
    const card = projectIdeasCard(
      "Sundog Radio",
      [
        { number: 12, title: "Show the cost of each run" },
        { number: 15, title: "Dark mode" },
      ],
      [3, 12],
    );
    expect(card.title).toBe("2 of your ideas for Sundog Radio");
    expect(card.body).toBe("- Show the cost of each run [#12]\n- Dark mode [#15]\nshown: 3,12,15");
    expect(parseProjectIdeasCard(card.body)).toEqual({
      ideas: [
        { number: 12, title: "Show the cost of each run" },
        { number: 15, title: "Dark mode" },
      ],
      shown: [3, 12, 15],
    });
    expect(parseProjectIdeasCard(null)).toEqual({ ideas: [], shown: [] });
  });

  it("uses the singular for one idea and is a nudge, not a request", () => {
    expect(projectIdeasCard("app", [{ number: 1, title: "A" }], []).title).toBe(
      "1 of your ideas for app",
    );
    expect(InboxItemKind.parse("project_ideas")).toBe("project_ideas");
    expect(inboxCountsAsWaiting({ kind: "project_ideas" })).toBe(false);
  });

  it("the Plan it brief names the idea source and asks for the owner's yes", () => {
    const brief = planItBrief({ number: 7, title: "Dark mode" }, "deachne/ideas", true);
    expect(brief).toContain("Idea source: deachne/ideas#7");
    expect(brief).toContain("explicit yes");
    expect(planItBrief({ number: 7, title: "Dark mode" }, "deachne/ideas", false)).not.toContain(
      "create_issue",
    );
  });
});
