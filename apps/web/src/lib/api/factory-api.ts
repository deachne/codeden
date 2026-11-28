import {
  type FactoryAdmitRequest,
  FactoryDigest,
  type FactoryDismissRequest,
  type FactoryFileFollowUpRequest,
  type FactoryItem,
  FactoryItemResponse,
  type FactoryLesson,
  FactoryLessonResponse,
  FactoryLoop,
  FactoryReleaseSnapshot,
  type FactoryRetryOptions,
  FactoryScorecard,
  type FactorySetTypeRequest,
  type FactorySpecDecisionRequest,
  type FactorySpotCheckRequestInit,
  FactorySpotCheckResponse,
  FactoryStatus,
  FeatureMapResponse,
  type GitHubIssueRef,
  type KillSwitchMode,
  type KillSwitchRequestInit,
  KillSwitchResponse,
  LessonCheckAcceptResponse,
  type OwnerCheck,
  OwnerCheckResponse,
  type OwnerCheckRun,
  type OwnerCheckRunRequest,
  OwnerCheckRunResponse,
  OwnerChecksResponse,
  type ParkedIdea,
  ParkedIdeaResponse,
  ParkedIdeasResponse,
  PlanResponse,
  type ScorecardDays,
  type SetAutonomyModeRequestInit,
  SetAutonomyModeResponse,
  VisionResponse,
} from "@codeden/contracts";
import type { Fetcher } from "./http";

/**
 * `/api/projects/:id/{autonomy,vision,kill-switch,factory/*}` and `/api/factory/kill-switch`
 * (§10.1, experimental): autonomy modes, the vision, the software/dark factory panel, its
 * items and controls.
 */
export interface FactoryApi {
  status(projectId: string): Promise<FactoryStatus>;
  /** One work item with what it cost so far. */
  item(projectId: string, itemId: string): Promise<FactoryItemResponse>;
  /**
   * The scorecard: first-pass merges, revise rounds, reverts, cost and time to merge by builder
   * and reviewer (provider and model) over the work that finished in the last `days`.
   */
  scorecard(projectId: string, days: ScorecardDays): Promise<FactoryScorecard>;
  /**
   * Switch mode (and save limits). Factory modes need a GitHub project (409
   * `not_a_github_project`), a vision file (409 `vision_required`) and limits with a daily
   * budget (400 `limits_required` / `budget_required`).
   */
  setMode(projectId: string, req: SetAutonomyModeRequestInit): Promise<SetAutonomyModeResponse>;
  /** The vision; the template with `exists: false` when the file is missing. */
  vision(projectId: string): Promise<VisionResponse>;
  saveVision(projectId: string, contents: string): Promise<VisionResponse>;
  /** The project plan (`.codeden/PLAN.md`, §8.5); the template with `exists: false` when missing. */
  plan(projectId: string): Promise<PlanResponse>;
  /** Save the plan; in a GitHub project it is also committed through a `codeden/plan` PR. */
  savePlan(projectId: string, contents: string): Promise<PlanResponse>;
  /** The feature map (`.codeden/FEATURE_MAP.md`, §8.5); the template with `exists: false` when missing. */
  featureMap(projectId: string): Promise<FeatureMapResponse>;
  /** Save the feature map; in a GitHub project it is also committed through a `codeden/feature-map` PR. */
  saveFeatureMap(projectId: string, contents: string): Promise<FeatureMapResponse>;
  /**
   * The project's kill switch, or every project's with `"global"`. On stops now by default;
   * `mode: "drain"` (a project's only) finishes the work in flight, then stops, optionally within
   * `drainLimitMin`. Off releases the switch and cancels a drain.
   */
  killSwitch(
    scope: { projectId: string } | "global",
    on: boolean,
    opts?: { mode?: KillSwitchMode; drainLimitMin?: number | null },
  ): Promise<KillSwitchResponse>;
  /** Clear a pause and the failure count, and cancel a drain. */
  resume(projectId: string): Promise<FactoryLoop>;
  /** Run one loop step now ("Check now"); returns the fresh status. */
  tick(projectId: string): Promise<FactoryStatus>;
  /**
   * Dark factory: start a scout round now, skipping the interval and the backlog threshold;
   * returns the fresh status. 409 `scout_unavailable` says why it can't (as
   * `status.scout.runNowBlockedBy` does).
   */
  runScout(projectId: string): Promise<FactoryStatus>;
  /** Today's digest, now (also raised in the inbox). */
  digest(projectId: string): Promise<FactoryDigest>;
  /** Let an issue from an untrusted author in (it is never merged automatically). */
  admit(projectId: string, req: FactoryAdmitRequest): Promise<FactoryItem>;
  /** Move an item that hasn't started to another pipeline. */
  setType(projectId: string, req: FactorySetTypeRequest): Promise<FactoryItem>;
  /**
   * Run a stopped item again: with its PR open, a fresh review of that PR (`rereview`, the
   * default then); otherwise, or with `rebuild`, from the first step. 409 `no_open_pr` when a
   * re-review is asked for without an open PR.
   */
  retry(projectId: string, itemId: string, opts?: FactoryRetryOptions): Promise<FactoryItem>;
  /**
   * Dismiss a failed item without an open PR: it is rejected with the reason. 409 `pr_open`
   * while its PR is open, `not_failed` for other stages.
   */
  dismiss(projectId: string, itemId: string, req?: FactoryDismissRequest): Promise<FactoryItem>;
  /**
   * Approve a feature's spec that waits for approval, or ask for changes to it (the builder
   * revises its analysis). 409 `spec_not_pending` when its spec doesn't wait.
   */
  decideSpec(
    projectId: string,
    itemId: string,
    req: FactorySpecDecisionRequest,
  ): Promise<FactoryItem>;
  /**
   * Forget one of the lessons the factory's reviewers recorded: it leaves the briefs and is never
   * learned again. 404 `lesson_not_found`.
   */
  forgetLesson(projectId: string, lessonId: string): Promise<FactoryLesson>;
  /**
   * "Build the check": the owner said yes to the suggested automatic check for a lesson; the
   * factory files the ordinary issue that builds it (saying yes twice returns the same issue).
   * 404 `lesson_not_found`, 409 `check_not_pending`.
   */
  acceptLessonCheck(projectId: string, lessonId: string): Promise<GitHubIssueRef>;
  /** The scout's parked ideas the list still shows (newest first). */
  parkedIdeas(projectId: string): Promise<ParkedIdea[]>;
  /** "Build it": file the idea as a factory issue; it becomes `building`. 404 `parked_idea_not_found`. */
  buildParkedIdea(projectId: string, ideaId: string): Promise<ParkedIdea>;
  /** "Not now": hide the idea (never deleted). 409 `parked_idea_building` once it is being built. */
  setParkedIdeaAside(projectId: string, ideaId: string): Promise<ParkedIdea>;
  /** "Not now" on one of the project's ideas card: label it `someday`. 404 `project_idea_not_found`. */
  setProjectIdeaAside(projectId: string, number: number): Promise<void>;
  /** "Plan it": the project's PM grills the idea with the owner; nothing is filed yet. */
  planProjectIdea(projectId: string, number: number): Promise<void>;
  /** The owner checks editor: the checks in force, the latest runs, whether a dev server is set. */
  ownerChecks(projectId: string): Promise<OwnerChecksResponse>;
  /** Write an owner check (409 `owner_checks_full`). */
  addOwnerCheck(projectId: string, text: string): Promise<OwnerCheck>;
  /** Change an owner check's wording; its last result is cleared. */
  editOwnerCheck(projectId: string, checkId: string, text: string): Promise<OwnerCheck>;
  /** Remove an owner check. */
  removeOwnerCheck(projectId: string, checkId: string): Promise<OwnerCheck>;
  /**
   * "Run owner checks" on a session's branch or a work item's PR (409 `no_owner_checks`,
   * `no_dev_server`, `no_provider`, `no_pull_request`).
   */
  runOwnerChecks(projectId: string, req: OwnerCheckRunRequest): Promise<OwnerCheckRun>;
  /**
   * "File issue": file one review follow-up of a merged item (by its position in `followUps`),
   * or link it to the open issue with the same title. Filing it again changes nothing; 400
   * `no_follow_up` when there is no such follow-up.
   */
  fileFollowUp(projectId: string, itemId: string, index: number): Promise<FactoryItem>;
  /**
   * "Dismiss" on the scout's held list: the review follow-up leaves it without an issue (the item
   * keeps it for "File issue"). 409 `follow_up_filed` once it has an issue.
   */
  dismissFollowUp(projectId: string, itemId: string, index: number): Promise<FactoryItem>;
  /**
   * A person's spot-check of a merge: Looks good, or Found a problem with a note (filed as a
   * follow-up issue unless `fileIssue: false`). The verdict is recorded even when GitHub doesn't
   * take the issue (`issueError`). 409 `spot_check_not_pending` when none waits.
   */
  spotCheck(
    projectId: string,
    itemId: string,
    req: FactorySpotCheckRequestInit,
  ): Promise<FactorySpotCheckResponse>;
  /**
   * "File issue": the follow-up issue of a spot-check problem recorded without one. 409
   * `spot_check_not_problem` or `spot_check_issue_filed`.
   */
  fileSpotCheckIssue(projectId: string, itemId: string): Promise<FactorySpotCheckResponse>;
  /**
   * Release the release branch's batch into the default branch (release mode, #4). 409
   * `release_mode_off`, `release_not_ready` or `release_conflict`.
   */
  releaseApprove(projectId: string): Promise<FactoryReleaseSnapshot>;
}

const enc = encodeURIComponent;

export function httpFactoryApi(http: Fetcher): FactoryApi {
  const { get, post, call } = http;
  const p = (id: string) => `/projects/${enc(id)}`;
  const item = (v: unknown) => FactoryItemResponse.parse(v).item;
  return {
    status: (id) => get(`${p(id)}/factory`, (v) => FactoryStatus.parse(v)),
    item: (id, itemId) =>
      get(`${p(id)}/factory/items/${enc(itemId)}`, (v) => FactoryItemResponse.parse(v)),
    scorecard: (id, days) =>
      get(`${p(id)}/factory/scorecard?days=${days}`, (v) => FactoryScorecard.parse(v)),
    setMode: (id, req) =>
      call("PUT", `${p(id)}/autonomy`, req, (v) => SetAutonomyModeResponse.parse(v)),
    vision: (id) => get(`${p(id)}/vision`, (v) => VisionResponse.parse(v)),
    saveVision: (id, contents) =>
      call("PUT", `${p(id)}/vision`, { contents }, (v) => VisionResponse.parse(v)),
    plan: (id) => get(`${p(id)}/plan`, (v) => PlanResponse.parse(v)),
    savePlan: (id, contents) =>
      call("PUT", `${p(id)}/plan`, { contents }, (v) => PlanResponse.parse(v)),
    featureMap: (id) => get(`${p(id)}/feature-map`, (v) => FeatureMapResponse.parse(v)),
    saveFeatureMap: (id, contents) =>
      call("PUT", `${p(id)}/feature-map`, { contents }, (v) => FeatureMapResponse.parse(v)),
    killSwitch: (scope, on, opts = {}) =>
      post(
        scope === "global" ? "/factory/kill-switch" : `${p(scope.projectId)}/kill-switch`,
        { on, ...opts } satisfies KillSwitchRequestInit,
        (v) => KillSwitchResponse.parse(v),
      ),
    resume: (id) => post(`${p(id)}/factory/resume`, {}, (v) => FactoryLoop.parse(v)),
    tick: (id) => post(`${p(id)}/factory/tick`, {}, (v) => FactoryStatus.parse(v)),
    runScout: (id) => post(`${p(id)}/factory/scout`, {}, (v) => FactoryStatus.parse(v)),
    digest: (id) => post(`${p(id)}/factory/digest`, {}, (v) => FactoryDigest.parse(v)),
    admit: (id, req) => post(`${p(id)}/factory/admit`, req, item),
    setType: (id, req) => post(`${p(id)}/factory/set-type`, req, item),
    retry: (id, itemId, opts) =>
      post(`${p(id)}/factory/items/${enc(itemId)}/retry`, opts ?? {}, item),
    dismiss: (id, itemId, req = {}) =>
      post(`${p(id)}/factory/items/${enc(itemId)}/dismiss`, req, item),
    decideSpec: (id, itemId, req) => post(`${p(id)}/factory/items/${enc(itemId)}/spec`, req, item),
    ownerChecks: (id) => get(`${p(id)}/owner-checks`, (v) => OwnerChecksResponse.parse(v)),
    addOwnerCheck: (id, text) =>
      post(`${p(id)}/owner-checks`, { text }, (v) => OwnerCheckResponse.parse(v).check),
    editOwnerCheck: (id, checkId, text) =>
      call(
        "PUT",
        `${p(id)}/owner-checks/${enc(checkId)}`,
        { text },
        (v) => OwnerCheckResponse.parse(v).check,
      ),
    removeOwnerCheck: (id, checkId) =>
      call(
        "DELETE",
        `${p(id)}/owner-checks/${enc(checkId)}`,
        undefined,
        (v) => OwnerCheckResponse.parse(v).check,
      ),
    runOwnerChecks: (id, req) =>
      post(`${p(id)}/owner-checks/run`, req, (v) => OwnerCheckRunResponse.parse(v).run),
    parkedIdeas: (id) =>
      get(`${p(id)}/factory/parked-ideas`, (v) => ParkedIdeasResponse.parse(v).ideas),
    buildParkedIdea: (id, ideaId) =>
      post(
        `${p(id)}/factory/parked-ideas/${enc(ideaId)}/build`,
        {},
        (v) => ParkedIdeaResponse.parse(v).idea,
      ),
    setParkedIdeaAside: (id, ideaId) =>
      post(
        `${p(id)}/factory/parked-ideas/${enc(ideaId)}/not-now`,
        {},
        (v) => ParkedIdeaResponse.parse(v).idea,
      ),
    setProjectIdeaAside: (id, number) =>
      post(`${p(id)}/factory/project-ideas/${number}/not-now`, {}, () => undefined),
    planProjectIdea: (id, number) =>
      post(`${p(id)}/factory/project-ideas/${number}/plan-it`, {}, () => undefined),
    acceptLessonCheck: (id, lessonId) =>
      call(
        "POST",
        `${p(id)}/factory/lessons/${enc(lessonId)}/check-suggestion/accept`,
        {},
        (v) => LessonCheckAcceptResponse.parse(v).issue,
      ),
    forgetLesson: (id, lessonId) =>
      call(
        "DELETE",
        `${p(id)}/factory/lessons/${enc(lessonId)}`,
        undefined,
        (v) => FactoryLessonResponse.parse(v).lesson,
      ),
    fileFollowUp: (id, itemId, index) =>
      post(
        `${p(id)}/factory/items/${enc(itemId)}/follow-ups/file`,
        { index } satisfies FactoryFileFollowUpRequest,
        item,
      ),
    dismissFollowUp: (id, itemId, index) =>
      post(
        `${p(id)}/factory/items/${enc(itemId)}/follow-ups/dismiss`,
        { index } satisfies FactoryFileFollowUpRequest,
        item,
      ),
    spotCheck: (id, itemId, req) =>
      post(`${p(id)}/factory/items/${enc(itemId)}/spot-check`, req, (v) =>
        FactorySpotCheckResponse.parse(v),
      ),
    fileSpotCheckIssue: (id, itemId) =>
      post(`${p(id)}/factory/items/${enc(itemId)}/spot-check/file-issue`, {}, (v) =>
        FactorySpotCheckResponse.parse(v),
      ),
    releaseApprove: (id) =>
      post(`${p(id)}/factory/release/approve`, {}, (v) => FactoryReleaseSnapshot.parse(v)),
  };
}
