import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rowToItemRecord } from "../src/db/rows";
import { items } from "../src/db/schema";
import { QuestionBroker } from "../src/services/sessions/questions";
import { createGithubEnv, type GithubEnv } from "./support/github-env";

const TURN = { threadId: "t1", turnId: "u1" };
const card = {
  header: "Pick",
  question: "Which one?",
  options: [{ label: "A" }, { label: "B" }],
  multiSelect: false,
  allowFreeText: false,
};

let env: GithubEnv;
let broker: QuestionBroker;

beforeEach(() => {
  env = createGithubEnv();
  broker = new QuestionBroker({
    db: env.db.db,
    store: env.store,
    sendMessage: () => async () => {},
    waitMs: 4 * 60_000,
  });
});
afterEach(async () => {
  broker.stop();
  vi.restoreAllMocks();
  await env.close();
});

const askedCards = () =>
  env.db.db
    .select()
    .from(items)
    .all()
    .map((r) => rowToItemRecord(r).item)
    .filter((i) => i.kind === "user_question");

describe("QuestionBroker shutdown", () => {
  it("does not let the wait timer keep the process alive", () => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      ...args: Parameters<typeof setTimeout>
    ) => {
      const t = real(...args);
      timers.push(t);
      return t;
    }) as typeof setTimeout);
    const session = env.addSession({ status: "running" });
    void broker.ask(session.id, TURN, card);
    expect(timers.length).toBeGreaterThan(0);
    expect(timers.filter((t) => t.hasRef())).toEqual([]);
  });

  it("stop() releases a pending wait as pending without marking the card answerable by chat", async () => {
    const session = env.addSession({ status: "running" });
    const asked = broker.ask(session.id, TURN, card, new AbortController().signal);
    const append = vi.spyOn(env.store, "append");
    broker.stop();
    await expect(asked).resolves.toMatchObject({ status: "pending" });
    // allowChatAnswer() would have appended an item.updated with answeredByChat.
    expect(append).not.toHaveBeenCalled();
    expect(askedCards()[0]).toMatchObject({ status: "in_progress" });
    expect(askedCards()[0]?.answeredByChat).toBeUndefined();
  });

  it("an abort after stop() and after the database closed does nothing", async () => {
    const session = env.addSession({ status: "running" });
    const controller = new AbortController();
    const asked = broker.ask(session.id, TURN, card, controller.signal);
    broker.stop();
    await asked;
    await env.close();
    expect(() => controller.abort()).not.toThrow();
    expect(() => broker.stop()).not.toThrow();
  });
});
