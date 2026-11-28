import { githubPrId, type InboxItem, lessonCheckLessonId } from "@codeden/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ExternalLink,
  Eye,
  FolderOpen,
  GitMerge,
  GitPullRequest,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { RecipeAnswerButtons } from "@/components/automations/recipe-answer";
import { SPOT_CHECKS_ANCHOR } from "@/components/factory/spot-checks";
import { ChecksBadge, ReviewDecisionBadge } from "@/components/github/github-bits";
import { PlanWithMeButton } from "@/components/project/plan-with-me-button";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { platform } from "@/lib/platform";
import { useLayoutStore } from "@/stores/layout";
import { RunFailedActions } from "./run-failed-actions";

const prIdOf = (item: InboxItem) =>
  item.projectId && item.pr ? githubPrId(item.projectId, item.pr.number) : null;

/** Checks and review state of a `pr_review` item's PR, from the synced pull requests. */
export function PrReviewStatus({ item }: { item: InboxItem }) {
  const client = useClient();
  const projectId = item.projectId;
  const number = item.pr?.number;
  const { data: list } = useQuery({
    queryKey: ["github", "prs", projectId, "all"],
    queryFn: () => client.github.prs(projectId ?? "", "all"),
    enabled: Boolean(projectId && number),
    staleTime: 30_000,
  });
  const data = list?.prs.find((p) => p.number === number);
  if (!data) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
      <ChecksBadge checks={data.checks} />
      <ReviewDecisionBadge decision={data.reviewDecision} />
      {data.mergeable === "conflicting" && (
        <span className="text-status-failed">Merge conflicts</span>
      )}
      {data.additions != null && data.deletions != null && data.changedFiles != null && (
        <span data-testid="pr-size" title="Lines added, lines removed, files changed">
          +{data.additions} −{data.deletions} · {data.changedFiles}{" "}
          {data.changedFiles === 1 ? "file" : "files"}
        </span>
      )}
    </div>
  );
}

/** The in-place answer for non-mirrored inbox items (§11.1); triage has its own card. */
export function InboxActions({ item }: { item: InboxItem }) {
  const client = useClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const openTab = useLayoutStore((s) => s.openRightTab);
  const fail = (e: Error) => toast.error("Couldn't update the item", { description: e.message });
  const dismiss = useMutation({
    mutationFn: () => client.resolveInbox(item.id, { status: "dismissed" }),
    onError: fail,
    onSuccess: () => toast.success("Dismissed"),
  });
  // Changed setup commands (#390): resolving allows them in new worktrees from then on.
  const allowSetup = useMutation({
    mutationFn: () => client.resolveInbox(item.id, { status: "resolved" }),
    onError: fail,
    onSuccess: () => toast.success("New worktrees run these setup commands from now on"),
  });
  // A suggested automatic check (#195): yes files the issue that builds it.
  const buildCheck = useMutation({
    mutationFn: async () => {
      if (!item.projectId) throw new Error("This item has no project");
      return client.factory.acceptLessonCheck(item.projectId, lessonCheckLessonId(item.id));
    },
    onError: fail,
    onSuccess: (issue) => {
      toast.success(`Filed issue #${issue.number} to build the check`);
      void queryClient.invalidateQueries({ queryKey: ["inbox"] });
    },
  });
  const merge = useMutation({
    mutationFn: async () => {
      const prId = prIdOf(item);
      if (!prId) throw new Error("This item has no pull request");
      const res = await client.github.merge(prId, { method: "squash" });
      if (!res.merged) throw new Error("GitHub did not merge the pull request");
      return res;
    },
    onError: (e) => toast.error("Couldn't merge", { description: e.message }),
    onSuccess: () => {
      toast.success(`Merged #${item.pr?.number}`);
      void queryClient.invalidateQueries({ queryKey: ["github"] });
    },
  });
  // Archiving again retries the worktree removal; the server resolves the item when it works.
  // A container kept for work it hasn't pushed (#337) can be deleted anyway from here.
  const removeAgain = useMutation({
    mutationFn: async (force: boolean) => {
      if (!item.sessionId) throw new Error("This item has no session");
      return client.archiveSession(item.sessionId, { force });
    },
    onError: fail,
    onSuccess: (res) => {
      const { status, message, unpushed } = res.worktree;
      if (status === "removed") {
        toast.success(unpushed ? "Container deleted" : "Worktree removed", {
          description: message ?? undefined,
        });
      } else if (status === "kept_changes" && unpushed) {
        toast.warning("The container was kept: it holds work that isn't pushed", {
          description: [message, "Delete anyway deletes this work for good."]
            .filter(Boolean)
            .join(". "),
          action: { label: "Delete anyway", onClick: () => removeAgain.mutate(true) },
          duration: 20_000,
        });
      } else {
        toast.error("Couldn't remove the worktree", { description: message ?? undefined });
      }
    },
  });
  const busy =
    dismiss.isPending ||
    merge.isPending ||
    removeAgain.isPending ||
    allowSetup.isPending ||
    buildCheck.isPending;
  const dismissButton = (
    <Button
      size="sm"
      variant="ghost"
      className="text-muted-foreground"
      onClick={() => dismiss.mutate()}
      disabled={busy}
    >
      Dismiss
    </Button>
  );

  switch (item.kind) {
    case "pr_review": {
      const openPr = () => {
        if (item.sessionId) {
          openTab("github");
          void navigate({ to: "/sessions/$sessionId", params: { sessionId: item.sessionId } });
        } else if (item.pr) platform.openExternal(item.pr.url);
      };
      return (
        <>
          <Button size="sm" onClick={() => merge.mutate()} disabled={busy || !prIdOf(item)}>
            <GitMerge /> {merge.isPending ? "Merging…" : "Merge"}
          </Button>
          <Button size="sm" variant="outline" onClick={openPr}>
            <GitPullRequest /> Open PR
          </Button>
          {item.pr && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => item.pr && platform.openExternal(item.pr.url)}
            >
              <ExternalLink /> GitHub
            </Button>
          )}
        </>
      );
    }
    case "run_failed":
      return <RunFailedActions item={item} busy={busy} dismissButton={dismissButton} />;
    case "cleanup_failed":
      return (
        <>
          <Button size="sm" onClick={() => removeAgain.mutate(false)} disabled={busy}>
            <RotateCcw /> {removeAgain.isPending ? "Removing…" : "Try again"}
          </Button>
          {dismissButton}
        </>
      );
    case "spot_check":
      // The factory's merges set aside for a person's look: the factory panel lists them, and
      // the page opens scrolled to that list.
      return (
        <>
          {item.projectId && (
            <Button
              size="sm"
              onClick={() =>
                void navigate({
                  to: "/projects/$projectId",
                  params: { projectId: item.projectId as string },
                  hash: SPOT_CHECKS_ANCHOR,
                })
              }
            >
              <Eye /> Open spot-checks
            </Button>
          )}
          {dismissButton}
        </>
      );
    case "setup_change":
      return (
        <>
          <Button size="sm" onClick={() => allowSetup.mutate()} disabled={busy}>
            <Play /> {allowSetup.isPending ? "Allowing…" : "Run them"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dismiss.mutate()} disabled={busy}>
            Don't run
          </Button>
        </>
      );
    case "lesson_check":
      return (
        <>
          <Button size="sm" onClick={() => buildCheck.mutate()} disabled={busy}>
            <ShieldCheck /> {buildCheck.isPending ? "Filing…" : "Build the check"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dismiss.mutate()} disabled={busy}>
            Skip for good
          </Button>
        </>
      );
    case "plan_project":
      // A project whose plan isn't approved (§8.5): plan it with the Planner, or open the project
      // to read a plan that's ready and approve it there. Approving resolves the card.
      return item.projectId ? (
        <>
          <PlanWithMeButton projectId={item.projectId} />
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void navigate({
                to: "/projects/$projectId",
                params: { projectId: item.projectId as string },
              })
            }
          >
            <FolderOpen /> Open project
          </Button>
          {dismissButton}
        </>
      ) : (
        dismissButton
      );
    case "recipe_question":
      // A recipe's "ask me" step (§10): Yes carries the recipe on, No stops it.
      return <RecipeAnswerButtons itemId={item.id} />;
    case "automation_result":
    case "message":
      return dismissButton;
    default:
      return null;
  }
}
