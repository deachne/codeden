import type { Project } from "@codeden/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { DocEditorPage, type EditableDoc } from "@/components/project/doc-editor-page";
import { PlanApprovalCard } from "@/components/project/plan-approval-card";
import { createMockClient } from "@/lib/api/mock";
import { FeatureMapPage } from "@/routes/feature-map";
import { PlanPage } from "@/routes/plan";
import { renderWithClient } from "./utils";

/** Feature map links (#225): reachable from the plan card and both doc pages; drafts don't leak. */

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
}));
// The code editor loads on demand; a textarea stands in for it.
vi.mock("@/components/on-demand", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/on-demand")>()),
  CodeEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const hrefs = () => Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));

describe("links", () => {
  it("the plan approval card offers the feature map", async () => {
    const project = { id: "p1", name: "P", planStatus: "awaiting_approval" } as Project;
    renderWithClient(<PlanApprovalCard project={project} />, createMockClient(), {
      withRouter: true,
    });
    const link = await screen.findByRole("link", { name: /Read the feature map/ });
    expect(link.getAttribute("href")).toBe("/projects/p1/feature-map");
  });

  it("the feature map page links back to the project, and the plan page links to the vision", async () => {
    renderWithClient(<FeatureMapPage projectId="p1" />, createMockClient(), { withRouter: true });
    await screen.findByTestId("feature-map-editor");
    expect(hrefs()).toContain("/projects/p1");
    expect(hrefs()).toContain("/projects/p1/plan");
  });

  it("the plan page's header links to the vision (not only the desktop sidebar)", async () => {
    renderWithClient(<PlanPage projectId="p1" />, createMockClient(), { withRouter: true });
    await screen.findByTestId("plan-editor");
    const header = document.querySelector("header") as HTMLElement;
    expect(header.querySelector('a[href="/projects/p1/vision"]')).toBeTruthy();
  });
});

describe("DocEditorPage", () => {
  const doc = (contents: string): EditableDoc => ({ path: "X.md", exists: true, contents });
  const page = (docKey: string, data: EditableDoc | undefined) => (
    <DocEditorPage
      docKey={docKey}
      noun="plan"
      icon={null}
      title="T"
      defaultPath="X.md"
      data={data}
      queryKey={["x"]}
      save={async () => doc("")}
      testId="ed"
      actions={null}
      aside={null}
    />
  );

  it("starts clean when the file changes to another project's", async () => {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { rerender } = render(page("plan-a", doc("A text")), { wrapper });
    const edit = (await screen.findByLabelText("editor")) as HTMLTextAreaElement;
    expect(edit.value).toBe("A text");
    fireEvent.change(edit, { target: { value: "A draft" } });
    expect((screen.getByLabelText("editor") as HTMLTextAreaElement).value).toBe("A draft");

    // Project B has the same text, so nothing about the saved file changes: only the key does.
    rerender(page("plan-b", doc("A text")));
    await waitFor(() =>
      expect((screen.getByLabelText("editor") as HTMLTextAreaElement).value).toBe("A text"),
    );
    expect(
      (screen.getByRole("button", { name: /Review & save/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
