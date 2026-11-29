import {
  type DevServerConfig,
  type PreviewStatusResult,
  type Project,
  previewWorkKey,
  type Session,
  type StartPreviewInput,
  type StartPreviewResult,
  type StartSessionRequest,
  type StartSessionResponse,
  type StopPreviewResult,
} from "@codeden/contracts";
import type { AppServices } from "./container";
import { type Exec, runTool } from "./exec";
import { projectDevServerAtHead } from "./factory/owner-checks";

/**
 * App previews for the owner (the PM's `start_preview` and `stop_preview`): the project's app
 * started from a branch's code in a preview session, so a review hand-off is a link that works.
 * The session runs the `devServer` of `.codeden/project.json` (the path owner checks use) and
 * opens it in the session browser; it stays up until the PM or the owner stops it. The owner's
 * "Try the app" buttons (`/api/projects/:id/preview`) call the same functions.
 */

/** The parts of the services a preview needs. */
export interface PreviewDeps {
  exec: Exec;
  sessions: {
    start(req: StartSessionRequest): Promise<StartSessionResponse>;
    stop(sessionId: string): Promise<Pick<Session, "status">>;
  };
  /** Hide the session and remove its throwaway worktree (the session archive path). */
  archive(sessionId: string): Promise<unknown>;
  /** The branch to run for a pull request: its head branch, or the base branch once it is merged. */
  prBranch(projectId: string, prNumber: number): Promise<string>;
  sessionRepo: { list(query: { projectId: string; workKey: string }): Session[] };
}

const ENDED = new Set(["completed", "failed", "stopped", "interrupted"]);

/** The branch's running preview session, if any. */
function running(deps: PreviewDeps, project: Project, key: string): Session | undefined {
  return deps.sessionRepo
    .list({ projectId: project.id, workKey: key })
    .find((s) => !ENDED.has(s.status) && !s.archivedAt);
}

/** The brief of the preview session: start the app, open it, keep it up, change nothing. */
export function previewPrompt(branch: string, dev: DevServerConfig): string {
  const where = dev.cwd ? ` in \`${dev.cwd}\`` : "";
  const port = dev.port ? ` It listens on port ${dev.port}.` : "";
  return [
    `**Preview**: run the project's app from the branch \`${branch}\` so its owner can try it. Don't change any file and don't judge the code.`,
    `Start the app with \`${dev.command}\`${where} (the \`devServer\` of \`.codeden/project.json\`).${port} Install the dependencies first if they are missing, non-interactively. Run the server in the background so your shell stays free, and wait until the port answers.`,
    "Then open it with `browser_open_dev_server` so the owner can also see it in this session's browser panel, and reply in one plain sentence that the app is running and at which address. If it doesn't start, say in one plain sentence what went wrong.",
    "Then stay idle. Leave the server running; stop it (and say so) only when you are told to, or when nobody has written to you for an hour.",
  ].join("\n");
}

/** Who starts a preview: a PM session (the default), or the owner from a button. */
export interface PreviewStarter {
  sessionId?: string | null;
  kind?: "pm" | "user";
}

/** Start the app from `branch`, or reuse the branch's preview. Refuses without a `devServer`. */
export async function startPreview(
  deps: PreviewDeps,
  project: Project,
  target: StartPreviewInput,
  by: PreviewStarter = {},
): Promise<StartPreviewResult> {
  // A pull request and its head branch are one preview: key by the resolved branch.
  const branch = target.branch ?? (await deps.prBranch(project.id, target.prNumber ?? 0));
  const key = previewWorkKey({ branch });
  // Overlapping calls for one preview share one start, so only one session is ever created.
  const pending = starting.get(`${project.id}:${key}`);
  if (pending) return pending;
  const run = startOnce(deps, project, branch, key, by).finally(() =>
    starting.delete(`${project.id}:${key}`),
  );
  starting.set(`${project.id}:${key}`, run);
  return run;
}

/** Previews being started right now, by project and work key. */
const starting = new Map<string, Promise<StartPreviewResult>>();

async function startOnce(
  deps: PreviewDeps,
  project: Project,
  branch: string,
  key: string,
  by: PreviewStarter,
): Promise<StartPreviewResult> {
  // Read the config from the freshest remote branch; offline, the local copy is used.
  if (project.kind === "github") {
    await deps
      .exec("git", ["fetch", "--", "origin", branch], { cwd: project.path, timeoutMs: 60_000 })
      .catch(() => undefined);
  }
  const dev = await projectDevServerAtHead(project, {
    exec: deps.exec,
    head: project.kind === "github" ? `origin/${branch}` : branch,
  });
  if (!dev) {
    return {
      status: "no_dev_server",
      message:
        "Set a devServer in .codeden/project.json so the app can be started. Tell the owner in one line that you are setting that up first, start a short builder session to find the right command and port and add devServer through a normal pull request, and try again after it merges.",
    };
  }
  const url = dev.port ? `http://127.0.0.1:${dev.port}` : null;
  const reached = (status: "started" | "reused", sessionId: string): StartPreviewResult => ({
    status,
    url,
    reachableFrom: "this-computer",
    sessionId,
    sessionLink: `/sessions/${sessionId}`,
    message: `${status === "reused" ? "The branch already has a preview running. " : ""}${
      url
        ? `${url} works only on the computer CodeDen runs on, not from a phone.`
        : "The devServer sets no port, so the address is what the preview session reports."
    } The session link works wherever CodeDen does.`,
  });
  const existing = running(deps, project, key);
  if (existing) return reached("reused", existing.id);
  const res = await deps.sessions.start({
    projectId: project.id,
    role: "agent",
    purpose: `Preview: ${branch}`.slice(0, 300),
    workKey: key,
    title: `Preview: ${branch}`.slice(0, 200),
    startedBy: { kind: by.kind ?? "pm", id: by.sessionId ?? undefined },
    parentSessionId: by.sessionId ?? undefined,
    workspace: {
      mode: "worktree",
      baseRef: project.kind === "github" ? `origin/${branch}` : branch,
      ...(project.kind === "github" ? { fetch: true } : {}),
    },
    input: { text: previewPrompt(branch, dev), from: by.sessionId ? "pm" : "codeden" },
    conflict: { resolution: "wait" },
  } as StartSessionRequest);
  if (res.status === "started" || res.status === "queued") return reached("started", res.sessionId);
  const other = res.status === "joined" ? res.sessionId : (running(deps, project, key)?.id ?? "");
  if (other) return reached("reused", other);
  throw new Error(`The preview didn't start (${res.status})`);
}

/** The target's running preview session, if any. Starts and changes nothing. */
async function runningFor(
  deps: PreviewDeps,
  project: Project,
  target: StartPreviewInput,
): Promise<Session | undefined> {
  const branch =
    target.branch ?? (await deps.prBranch(project.id, target.prNumber ?? 0).catch(() => ""));
  return (
    (branch ? running(deps, project, previewWorkKey({ branch })) : undefined) ??
    running(deps, project, previewWorkKey(target))
  );
}

/** Whether the target has a preview up, and where (the buttons' state). */
export async function previewStatus(
  deps: PreviewDeps,
  project: Project,
  target: StartPreviewInput,
): Promise<PreviewStatusResult> {
  const session = await runningFor(deps, project, target);
  return session
    ? { status: "running", sessionId: session.id, sessionLink: `/sessions/${session.id}` }
    : { status: "none" };
}

/**
 * The services a preview needs, as the PM tools and the owner's routes both wire them. `cached`
 * reads a pull request from the synced copy instead of GitHub, for the buttons' status polling.
 */
export function previewDeps(services: AppServices, opts: { cached?: boolean } = {}): PreviewDeps {
  return {
    exec: runTool,
    sessions: services.sessions,
    archive: (id) => services.worktreeCleanup.archive(id, { force: true }),
    sessionRepo: services.sessionRepo,
    // An open pull request runs from its head branch; a merged one from the branch it went
    // into, since GitHub usually deletes the head branch after the merge.
    prBranch: async (id, n) => {
      const pr = await services.github.getPrStatus(id, n, { cached: opts.cached });
      return pr.state === "merged" ? pr.baseBranch : pr.headBranch;
    },
  };
}

/** Stop the branch's preview session. */
export async function stopPreview(
  deps: PreviewDeps,
  project: Project,
  target: StartPreviewInput,
): Promise<StopPreviewResult> {
  const name = target.prNumber !== undefined ? `pull request #${target.prNumber}` : target.branch;
  const session = await runningFor(deps, project, target);
  if (!session) return { status: "none", message: `No preview is running for ${name}.` };
  await deps.sessions.stop(session.id);
  // The preview is throwaway: archiving removes its worktree and node_modules, and clears the sidebar.
  await deps.archive(session.id);
  return { status: "stopped", message: `The preview for ${name} was stopped.` };
}
