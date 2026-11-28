import { type InboxItem, parseProjectIdeasCard } from "@codeden/contracts";
import { useMutation } from "@tanstack/react-query";
import { Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";

/**
 * "N of your ideas for <project>": the owner's own ideas from the Ideas repository, brought up by
 * the project's PM, in the look of the parked-ideas card. Each idea has **Plan it** (the PM grills
 * it with the owner and files an issue only after their yes) and **Not now** (the idea is set
 * aside as someday). Nothing is built from the card. Dismiss only closes it.
 */
export function ProjectIdeasCard({ item }: { item: InboxItem }) {
  const client = useClient();
  const open = item.status === "open";
  const projectId = item.projectId;
  const { ideas } = parseProjectIdeasCard(item.body);
  const close = useMutation({
    mutationFn: () => client.resolveInbox(item.id, { status: "dismissed" }),
    onError: (e: Error) => toast.error("Couldn't close the card", { description: e.message }),
  });
  const act = useMutation({
    mutationFn: ({ number, plan }: { number: number; plan: boolean }) =>
      !projectId
        ? Promise.resolve()
        : plan
          ? client.factory.planProjectIdea(projectId, number)
          : client.factory.setProjectIdeaAside(projectId, number),
    onSuccess: (_v, { plan }) =>
      toast.success(plan ? "Sent to the project manager to plan with you" : "Set aside for later"),
    onError: (e: Error) => toast.error("That didn't work", { description: e.message }),
  });
  return (
    <div
      className="rounded-xl border-2 border-status-done bg-card px-4 py-3"
      data-testid="project-ideas-card"
    >
      <h3 className="flex items-center gap-2 text-[14px] font-medium">
        <Lightbulb className="size-4 text-status-done" /> {item.title}
      </h3>
      <ul className="mt-2 space-y-2 text-[13px]">
        {ideas.map((idea) => (
          <li key={idea.number} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-muted-foreground">• {idea.title}</span>
            {open && (
              <span className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => act.mutate({ number: idea.number, plan: true })}
                >
                  Plan it
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={act.isPending}
                  onClick={() => act.mutate({ number: idea.number, plan: false })}
                >
                  Not now
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => close.mutate()}
            disabled={close.isPending}
          >
            Dismiss
          </Button>
        </div>
      )}
    </div>
  );
}
