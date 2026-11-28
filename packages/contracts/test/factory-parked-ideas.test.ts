import { describe, expect, it } from "vitest";
import {
  EventEnvelope,
  ideasIssueBody,
  ideasProjectLabel,
  inboxCountsAsWaiting,
  ParkedIdea,
  ParkIdeaRequest,
  parkedIdeaKey,
  parkedIdeaLooseKey,
  parkedIdeaShown,
  parkedIdeasCard,
  Settings,
} from "../src";

const idea = ParkedIdea.parse({
  id: "11111111-1111-4111-8111-111111111111",
  projectId: "22222222-2222-4222-8222-222222222222",
  title: "Show what each agent run cost",
  key: parkedIdeaKey("Show what each agent run cost"),
  whyLiked: "You see which jobs are expensive.",
  whyParked: "Smaller than the three picked.",
  status: "parked",
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
});

describe("parked ideas", () => {
  it("round-trips through its event and fills defaults", () => {
    expect(idea.details).toBeNull();
    expect(idea.ideasIssue).toBeNull();
    expect(idea.pendingLabels).toEqual([]);
    const event = EventEnvelope.parse({
      seq: 1,
      ts: "2026-11-01T10:00:00.000Z",
      type: "factory.parked_idea.updated",
      sessionId: null,
      payload: { idea },
    });
    expect(JSON.parse(JSON.stringify(event))).toEqual(event);
  });

  it("requires both reasons from the scout", () => {
    const ok = { title: "T", whyLiked: "a", whyParked: "b" };
    expect(ParkIdeaRequest.safeParse(ok).success).toBe(true);
    expect(ParkIdeaRequest.safeParse({ ...ok, whyParked: "  " }).success).toBe(false);
    expect(ParkIdeaRequest.safeParse({ ...ok, whyLiked: undefined }).success).toBe(false);
  });

  it("treats the same title the same way whatever the case or end punctuation", () => {
    expect(parkedIdeaKey("  Warn me  early. ")).toBe(parkedIdeaKey("warn me early"));
  });

  it("gives reworded titles one loose key: word endings and small filler words don't matter", () => {
    const loose = parkedIdeaLooseKey;
    expect(loose("Use plain words in the archive project dialog")).toBe(
      loose("Use plainer words in archive project dialog."),
    );
    expect(loose("Show what each agent run cost")).toBe(loose("Shows what each agent run costs"));
    // A different idea keeps a different key, and word order still counts.
    expect(loose("Use plain words in the archive project dialog")).not.toBe(
      loose("Use plain words in the delete project dialog"),
    );
    expect(loose("Warn me early")).not.toBe(loose("Early warn me"));
    // Nothing but filler: no loose key, so the exact key alone decides.
    expect(loose("The a of")).toBe("");
  });

  it("shows only parked ideas younger than 60 days", () => {
    const at = (days: number) => new Date(Date.parse(idea.createdAt) + days * 86_400_000);
    expect(parkedIdeaShown(idea, at(59))).toBe(true);
    expect(parkedIdeaShown(idea, at(61))).toBe(false);
    expect(parkedIdeaShown({ ...idea, status: "not_now" }, at(1))).toBe(false);
    expect(parkedIdeaShown({ ...idea, status: "building" }, at(1))).toBe(false);
  });

  it("writes the Ideas issue with the date first and both reasons", () => {
    const body = ideasIssueBody(idea);
    expect(body.split("\n")[0]).toBe("Parked 2026-11-01");
    expect(body).toContain("Why the scout liked it");
    expect(body).toContain("Why it's parked");
  });

  it("defaults the Ideas repository setting", () => {
    expect(Settings.parse({}).factory.ideasRepo).toBe("deachne/ideas");
  });

  it("words the Inbox card with at most 5 bullets, then 'and N more'", () => {
    expect(parkedIdeasCard(["One"])).toEqual({
      title: "1 new idea parked by the scout",
      body: "- One",
    });
    const seven = parkedIdeasCard(["a", "b", "c", "d", "e", "f", "g"]);
    expect(seven.title).toBe("7 new ideas parked by the scout");
    expect(seven.body.split("\n")).toEqual(["- a", "- b", "- c", "- d", "- e", "- and 2 more"]);
    expect(parkedIdeasCard(["a", "b", "c", "d", "e"]).body).not.toContain("more");
  });

  it("doesn't count the parked-ideas card as waiting on you", () => {
    expect(inboxCountsAsWaiting({ kind: "parked_ideas" })).toBe(false);
    expect(inboxCountsAsWaiting({ kind: "pr_review" })).toBe(true);
  });
});

describe("ideasProjectLabel", () => {
  it("files an idea under its project's name in lowercase with dashes", () => {
    expect(ideasProjectLabel("codeden")).toBe("codeden");
    expect(ideasProjectLabel("emoji-it")).toBe("emoji-it");
    expect(ideasProjectLabel("Sundog Radio")).toBe("sundog-radio");
    expect(ideasProjectLabel("  sabr_lab! ")).toBe("sabr-lab");
    expect(ideasProjectLabel("???")).toBe("codeden");
  });
});
