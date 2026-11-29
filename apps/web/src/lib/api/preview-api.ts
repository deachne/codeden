import {
  PreviewStatusResult,
  type StartPreviewInput,
  StartPreviewResult,
  StopPreviewResult,
} from "@codeden/contracts";
import type { Fetcher } from "./http";
import { qs } from "./http-features";

/**
 * The owner's "Try the app" buttons: start a project's app from a pull request or a branch, see
 * whether it runs, stop it. `/api/projects/:id/preview`, the same service as the PM's tools.
 */
export interface PreviewApi {
  /** Start the app, or reuse the running preview. `no_dev_server` when the project can't start one. */
  start(projectId: string, target: StartPreviewInput): Promise<StartPreviewResult>;
  /** Whether the target has a preview up; starts nothing. */
  status(projectId: string, target: StartPreviewInput): Promise<PreviewStatusResult>;
  /** Stop the preview and remove its throwaway copy of the code. */
  stop(projectId: string, target: StartPreviewInput): Promise<StopPreviewResult>;
}

const base = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/preview`;

export function httpPreviewApi(http: Fetcher): PreviewApi {
  return {
    start: (id, target) => http.post(base(id), target, (v) => StartPreviewResult.parse(v)),
    status: (id, target) =>
      http.get(`${base(id)}${qs({ ...target })}`, (v) => PreviewStatusResult.parse(v)),
    stop: (id, target) =>
      http.call("DELETE", `${base(id)}${qs({ ...target })}`, undefined, (v) =>
        StopPreviewResult.parse(v),
      ),
  };
}

/** The mock client: every project can start a preview, kept in memory per target. */
export function mockPreviewApi(): PreviewApi {
  const running = new Map<string, string>();
  const key = (id: string, t: StartPreviewInput) => `${id}:${t.prNumber ?? t.branch}`;
  let next = 0;
  return {
    async start(id, target) {
      const reused = running.has(key(id, target));
      const sessionId = running.get(key(id, target)) ?? `mock-preview-${++next}`;
      running.set(key(id, target), sessionId);
      return {
        status: reused ? "reused" : "started",
        url: "http://127.0.0.1:5173",
        reachableFrom: "this-computer",
        sessionId,
        sessionLink: `/sessions/${sessionId}`,
        message: "The preview is running.",
      };
    },
    async status(id, target) {
      const sessionId = running.get(key(id, target));
      return sessionId
        ? { status: "running", sessionId, sessionLink: `/sessions/${sessionId}` }
        : { status: "none" };
    },
    async stop(id, target) {
      const had = running.delete(key(id, target));
      return had
        ? { status: "stopped", message: "The preview was stopped." }
        : { status: "none", message: "No preview is running." };
    },
  };
}
