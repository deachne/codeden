import { z } from "zod";
import { defineTool } from "../../define";
import { asTool } from "../factory/shared";

/** `list_project_ideas`: the owner's own ideas for this project, from the Ideas repository. */
export const listProjectIdeas = defineTool({
  name: "list_project_ideas",
  description:
    "List the owner's open ideas for this project from their Ideas repository (read-only): the owner's own first, then the scout's, leaving out ideas already moved, done or set aside (someday). Each has `shown: true` once it was put on the owner's Inbox card: don't bring such an idea up again. Works for any project, with or without a GitHub repository. `unreachable: true` means GitHub did not answer: say so in one line and carry on.",
  roles: ["pm"],
  scope: "project",
  input: z.object({}),
  handler: async (_input, { services, projectId }) =>
    asTool(async () => {
      const res = await services.factory.listProjectIdeas(projectId);
      return { count: res.ideas.length, ...res };
    }),
});

/** `show_project_ideas`: put the ideas not shown yet on the owner's Inbox card. */
export const showProjectIdeas = defineTool({
  name: "show_project_ideas",
  description:
    'Put the owner\'s ideas for this project that were not shown yet on one Inbox card ("N of your ideas for <project>"), with Plan it and Not now buttons on each idea. Call it after list_project_ideas when some idea has `shown: false` and fits the work at hand. Nothing is filed or built from the card: Plan it starts a grill with the owner, and you file an issue only after their yes. Does nothing when every idea was shown already.',
  roles: ["pm"],
  scope: "project",
  input: z.object({}),
  handler: async (_input, { services, projectId }) =>
    asTool(() => services.factory.showProjectIdeas(projectId)),
});
