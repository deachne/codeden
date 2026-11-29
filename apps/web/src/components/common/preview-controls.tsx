import type { StartPreviewInput } from "@codeden/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, Play, Square } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { useLayoutStore } from "@/stores/layout";

/**
 * "Try the app": start the project's app from a pull request or a branch so the owner can use it
 * (the same preview as the project manager's `start_preview`). While it runs, **Open preview**
 * goes to the session that shows the app (it works from a phone too) and **Stop preview** removes
 * it. A project that can't start one yet says so in plain words.
 */

/** What the owner reads when the project has no `devServer` yet. */
export const NO_PREVIEW_MESSAGE =
  "This project isn't set up to start the app for a preview yet. Ask the project manager to set up how the app starts, then try again.";

const previewKey = (projectId: string, target: StartPreviewInput) =>
  ["preview", projectId, target.prNumber ?? null, target.branch ?? null] as const;

/** How often a shown button re-checks whether the preview is still up. */
const STATUS_REFRESH_MS = 20_000;

export function PreviewControls({
  projectId,
  target,
  size = "xs",
}: {
  projectId: string;
  /** The pull request (its number) or the branch to run. */
  target: StartPreviewInput;
  size?: "xs" | "sm";
}) {
  const client = useClient();
  const queryClient = useQueryClient();
  const key = previewKey(projectId, target);
  // The "not set up" notice belongs to one target: switching to another never shows a stale one.
  const targetId = key.join("|");
  const [notSetUpFor, setNotSetUpFor] = useState<string | null>(null);
  const notSetUp = notSetUpFor === targetId;
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const status = useQuery({
    queryKey: key,
    queryFn: () => client.preview.status(projectId, target),
    refetchInterval: STATUS_REFRESH_MS,
  });
  const start = useMutation({
    mutationFn: () => client.preview.start(projectId, target),
    onSuccess: (res) => {
      if (res.status === "no_dev_server") {
        setNotSetUpFor(targetId);
        return;
      }
      setNotSetUpFor(null);
      toast.success(
        res.status === "reused" ? "The preview is already running" : "Starting the app…",
        { description: "Open preview shows it as soon as it is up." },
      );
      void refresh();
    },
    onError: (e) => toast.error("Couldn't start the app", { description: e.message }),
  });
  const stop = useMutation({
    mutationFn: () => client.preview.stop(projectId, target),
    onSuccess: () => {
      toast.success("Preview stopped");
      void refresh();
    },
    onError: (e) => toast.error("Couldn't stop the preview", { description: e.message }),
  });
  const running = status.data?.status === "running" ? status.data : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid="preview-controls">
      {running ? (
        <>
          <Button size={size} variant="outline" asChild>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: running.sessionId }}
              onClick={() => useLayoutStore.getState().openRightTab("browser")}
              title="Shows the running app. Works from your phone too."
            >
              <ExternalLink /> Open preview
            </Link>
          </Button>
          <Button
            size={size}
            variant="outline"
            onClick={() => stop.mutate()}
            disabled={stop.isPending}
          >
            <Square /> {stop.isPending ? "Stopping…" : "Stop preview"}
          </Button>
        </>
      ) : (
        <Button
          size={size}
          variant="outline"
          onClick={() => start.mutate()}
          disabled={start.isPending}
        >
          <Play /> {start.isPending ? "Starting…" : "Try the app"}
        </Button>
      )}
      {notSetUp && !running && (
        <span className="basis-full text-2xs text-muted-foreground" role="status">
          {NO_PREVIEW_MESSAGE}
        </span>
      )}
    </span>
  );
}
