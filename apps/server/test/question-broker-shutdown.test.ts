import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
afterEach(() => {
  vi.restoreAllMocks();
});

describe("QuestionBroker shutdown", () => {
  it("does not let the wait timer keep the process alive", async () => {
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
    const controller = new AbortController();
    void broker.ask(session.id, TURN, card, controller.signal);
    const waitTimer = timers.find((t) => t.hasRef());
    // Every timer the wait scheduled must be unref'd.
    expect(waitTimer).toBeUndefined();
    controller.abort();
    env.close();
  });

  it("stop() releases a pending wait as pending and never touches the closed database", async () => {
    const session = env.addSession({ status: "running" });
    const controller = new AbortController();
    const asked = broker.ask(session.id, TURN, card, controller.signal);
    broker.stop();
    await expect(asked).resolves.toMatchObject({ status: "pending" });
    env.close();
    // An abort after shutdown must not query the closed database.
    expect(() => controller.abort()).not.toThrow();
  });
});
