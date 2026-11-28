import type { AnswerPicture, RuntimeResponse } from "@codeden/contracts";
import { describe, expect, it, vi } from "vitest";
import { picturesNote, picturesOnlyText } from "../src/services/sessions/answer-pictures";
import { SessionService } from "../src/services/sessions/session-service";

const picture: AnswerPicture = {
  type: "image",
  mediaType: "image/png",
  name: "field.png",
  source: {
    type: "base64",
    data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  },
};
const answer: RuntimeResponse = { kind: "answer", answers: { q1: ["Canola"] } };

/** A service with a scripted runner and a question broker that doesn't know the request (a provider-native card). */
function setup() {
  const request = vi.fn(async () => ({}));
  const closeForRequest = vi.fn();
  const service = new SessionService({
    repo: { get: () => ({ id: "s1", provider: "claude" }) },
    runner: { request, providers: () => [] },
    inbox: { closeForRequest },
    questions: { respond: async () => false },
  } as never);
  const send = vi.spyOn(service, "send").mockResolvedValue({} as never);
  return { service, request, closeForRequest, send };
}

describe("SessionService.respond on a provider-native question card", () => {
  it("tells the agent the pictures follow, keeps the inbox answer as given, and sends the pictures", async () => {
    const { service, request, closeForRequest, send } = setup();
    await service.respond("s1", { requestId: "r1", response: answer, pictures: [picture] });
    expect(request).toHaveBeenCalledWith({
      name: "session.respond",
      sessionId: "s1",
      requestId: "r1",
      response: { kind: "answer", answers: { q1: ["Canola", picturesNote(1)] } },
    });
    expect(closeForRequest).toHaveBeenCalledWith("s1", "r1", {
      answers: { q1: ["Canola"] },
      decidedBy: "user",
    });
    expect(send).toHaveBeenCalledWith(
      "s1",
      { input: { text: picturesOnlyText(1), attachments: [picture] }, whenBusy: "queue" },
      "user",
      { lateAnswer: true },
    );
  });

  it("forwards an answer without pictures unchanged and sends nothing more", async () => {
    const { service, request, send } = setup();
    await service.respond("s1", { requestId: "r1", response: answer, pictures: [] });
    expect(request).toHaveBeenCalledWith({
      name: "session.respond",
      sessionId: "s1",
      requestId: "r1",
      response: answer,
    });
    expect(send).not.toHaveBeenCalled();
  });
});
