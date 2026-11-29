import { PreviewTargetQuery, StartPreviewInput } from "@codeden/contracts";
import { Hono } from "hono";
import type { AppServices } from "../services/container";
import { badRequest } from "../services/errors";
import { previewDeps, previewStatus, startPreview, stopPreview } from "../services/preview";
import { jsonBody, queryOf } from "./validate";

/**
 * `/api/projects/:id/preview`: the owner's "Try the app" buttons. `POST` starts the project's
 * app from a pull request or a branch (or reuses the one running), `GET` says whether it runs,
 * `DELETE` stops it. Thin wrappers over the same functions as the PM's `start_preview` and
 * `stop_preview` tools; a project without a `devServer` answers `no_dev_server`, not an error.
 */
export function projectPreviewRoutes(s: AppServices) {
  /** The project, refused when archived (its tools refuse it too). */
  const projectOf = (id: string) => {
    const project = s.projects.get(id);
    if (project.archivedAt) throw badRequest(`${project.name} is archived`);
    return project;
  };
  return new Hono()
    .get("/:id/preview", queryOf(PreviewTargetQuery), async (c) =>
      c.json(
        await previewStatus(
          previewDeps(s, { cached: true }),
          projectOf(c.req.param("id")),
          c.req.valid("query"),
        ),
      ),
    )
    .post("/:id/preview", jsonBody(StartPreviewInput), async (c) =>
      c.json(
        await startPreview(previewDeps(s), projectOf(c.req.param("id")), c.req.valid("json"), {
          kind: "user",
        }),
      ),
    )
    .delete("/:id/preview", queryOf(PreviewTargetQuery), async (c) =>
      c.json(await stopPreview(previewDeps(s), projectOf(c.req.param("id")), c.req.valid("query"))),
    );
}
