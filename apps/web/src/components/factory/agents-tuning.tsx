import type {
  FactoryTuning,
  ProviderInfo,
  ReasoningEffort,
  ReviewerFallback,
  SetupCheck,
} from "@codeden/contracts";
import { type ReactNode, useId } from "react";
import { Field } from "@/components/automations/form-bits";
import {
  lowerFirst,
  providerAvailability,
  providerOptionLabel,
  TOO_OLD,
} from "@/components/composer/model-picker/logic";
import { usePriceCues } from "@/components/usage/use-price-cues";
import { useSetupStatus, useSnapshotData } from "@/lib/queries";
import { ModelNote, type TrackRecordRole } from "./model-note";

/** The agent knobs of the factory's tuning: who builds and who reviews, on which model. */
export type AgentsDraft = Pick<
  FactoryTuning,
  | "builderProvider"
  | "builderModel"
  | "builderEffort"
  | "docsBuilderProvider"
  | "docsBuilderModel"
  | "docsBuilderEffort"
  | "reviewerProvider"
  | "reviewerModel"
  | "reviewerFallback"
>;

const FALLBACKS: Array<{ id: ReviewerFallback; label: string }> = [
  { id: "builder", label: "Review on the builder's provider and model" },
  { id: "any", label: "Review on any available provider" },
  { id: "wait", label: "Wait until it is available again" },
];

/** What a review does while its chosen provider can't run, by `reviewerFallback`. */
const REVIEWS_MEANWHILE: Record<ReviewerFallback, string> = {
  builder: "reviews run on the builder's provider and model",
  any: "reviews run on any available provider",
  wait: "reviews wait",
};

const SELECT =
  "h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] disabled:opacity-60";

/**
 * Builder, docs builder and reviewer provider and model (§10.1), from the runner's provider
 * list. `Automatic` keeps the defaults: builders on the project's provider, reviewers on a
 * different provider from the builder's; docs build like everything else until a docs builder is
 * chosen. A model applies only to a chosen provider. Providers that can't run (from the setup
 * checks) say why, and choosing one says what happens until it can.
 */
export function AgentsTuning({
  value,
  onChange,
  projectId,
}: {
  value: AgentsDraft;
  onChange: (next: AgentsDraft) => void;
  /** With a project: each model also shows how it did on that project's work (30 days). */
  projectId?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-3 border-t border-border pt-4" data-testid="agents-tuning">
      <div>
        <p className="text-[13px] font-medium">Agents</p>
        <p className="text-3xs text-muted-foreground">
          A reviewer on a different provider from the builder gives the most independent review.
          Docs builds can run on a cheaper model. Providers that aren't signed in, are too old to
          run or are at their usage limit are skipped.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <AgentPicker
          id={`${id}-b`}
          label="Builder"
          projectId={projectId}
          trackRecord="builders"
          provider={value.builderProvider}
          model={value.builderModel}
          effort={value.builderEffort}
          onEffortChange={(builderEffort) => onChange({ ...value, builderEffort })}
          meanwhile="builders start on another available provider"
          onChange={(builderProvider, builderModel) =>
            onChange({ ...value, builderProvider, builderModel, builderEffort: null })
          }
        />
        <AgentPicker
          id={`${id}-d`}
          label="Docs builder"
          projectId={projectId}
          trackRecord="builders"
          provider={value.docsBuilderProvider ?? ""}
          model={value.docsBuilderModel}
          effort={value.docsBuilderEffort}
          onEffortChange={(docsBuilderEffort) => onChange({ ...value, docsBuilderEffort })}
          autoValue=""
          autoLabel="Same as builders"
          hint="Builds of docs items (READMEs, guides, comments). Same as builders: they build on the builder's provider and model. Feature and bug builds always use the builder's."
          meanwhile="docs builds start on another available provider"
          onChange={(provider, docsBuilderModel) =>
            onChange({
              ...value,
              docsBuilderProvider: provider || null,
              docsBuilderModel,
              docsBuilderEffort: null,
            })
          }
        />
        <AgentPicker
          id={`${id}-r`}
          label="Reviewer"
          projectId={projectId}
          trackRecord="reviewers"
          provider={value.reviewerProvider}
          model={value.reviewerModel}
          autoLabel="Automatic (a different provider from the builder)"
          meanwhile={REVIEWS_MEANWHILE[value.reviewerFallback]}
          onChange={(reviewerProvider, reviewerModel) =>
            onChange({ ...value, reviewerProvider, reviewerModel })
          }
        />
      </div>
      <Field
        label="When the reviewer's provider is unavailable"
        htmlFor={`${id}-fb`}
        hint="Unavailable means not installed, not signed in, at its usage limit, or failing to start. With no provider available at all, the review waits."
      >
        <select
          id={`${id}-fb`}
          className={SELECT}
          value={value.reviewerFallback}
          onChange={(e) =>
            onChange({ ...value, reviewerFallback: e.target.value as ReviewerFallback })
          }
        >
          {FALLBACKS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

/**
 * A "<label> provider" picker and its "<label> model" picker, side by side in the settings grid.
 * Changing the provider resets the model to the provider's default; the parent resets the effort with either.
 */
export function AgentPicker({
  id,
  label,
  provider,
  model,
  effort,
  onEffortChange,
  autoValue = "auto",
  autoLabel,
  hint,
  meanwhile,
  projectId,
  trackRecord,
  onChange,
}: {
  id: string;
  /** "Builder": the pickers read "Builder provider" and "Builder model". */
  label: string;
  provider: string;
  model: string | null;
  /** With `onEffortChange`: an effort picker after the model, listing what the model supports. */
  effort?: ReasoningEffort | null;
  onEffortChange?: (effort: ReasoningEffort | null) => void;
  /** The value of the first option, which keeps the default ("auto"). */
  autoValue?: string;
  autoLabel?: string;
  hint?: string;
  /** What happens while the chosen provider can't run, e.g. "reviews wait". */
  meanwhile: string;
  /** With `trackRecord`: the model's 30-day track record on this project's work, beside its price. */
  projectId?: string;
  trackRecord?: TrackRecordRole;
  onChange: (provider: string, model: string | null) => void;
}) {
  const providers = useSnapshotData((s) => s.runner.providers, []);
  const checks = useSetupStatus({ staleTime: 60_000 }).data?.checks;
  return (
    <>
      <ProviderSelect
        id={`${id}p`}
        label={`${label} provider`}
        providers={providers}
        checks={checks}
        value={provider}
        autoValue={autoValue}
        autoLabel={autoLabel}
        hint={hint}
        meanwhile={meanwhile}
        onChange={(next) => onChange(next, null)}
      />
      <ModelSelect
        id={`${id}m`}
        label={`${label} model`}
        provider={providers.find((p) => p.id === provider)}
        value={model}
        projectId={projectId}
        trackRecord={trackRecord}
        onChange={(next) => onChange(provider, next)}
      />
      {onEffortChange && (
        <div className="sm:col-span-2">
          <EffortSelect
            id={`${id}e`}
            label={`${label} effort`}
            provider={providers.find((p) => p.id === provider)}
            model={model}
            value={effort ?? null}
            onChange={onEffortChange}
          />
        </div>
      )}
    </>
  );
}

function ProviderSelect({
  id,
  label,
  providers,
  checks,
  value,
  autoValue = "auto",
  autoLabel = "Automatic",
  hint,
  meanwhile,
  onChange,
}: {
  id: string;
  label: string;
  providers: ProviderInfo[];
  checks: readonly SetupCheck[] | undefined;
  value: string;
  autoValue?: string;
  autoLabel?: string;
  hint?: string;
  /** What happens while the chosen provider can't run, e.g. "reviews wait". */
  meanwhile: string;
  onChange: (provider: string) => void;
}) {
  const chosen = providers.find((p) => p.id === value);
  const availability = chosen ? providerAvailability(chosen.id, checks) : null;
  let help: ReactNode;
  if (chosen && availability && !availability.ready) {
    // A CLI too old says which version it needs: "Gemini CLI 0.36.0 is too old (needs 0.68.0+)".
    const why =
      availability.reason === TOO_OLD && availability.detail
        ? availability.detail
        : `${chosen.displayName}: ${lowerFirst(availability.reason ?? "Not ready")}`;
    help = (
      <span className="text-status-waiting">
        {why}
        {availability.command && (
          <>
            {" "}
            (run <code className="rounded bg-muted px-1 font-mono">{availability.command}</code>)
          </>
        )}
        . Until it can run, {meanwhile}.
      </span>
    );
  }
  return (
    <Field label={label} htmlFor={id} hint={hint} help={help}>
      <select id={id} className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={autoValue}>{autoLabel}</option>
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {providerOptionLabel(p.displayName, providerAvailability(p.id, checks))}
          </option>
        ))}
        {!chosen && value !== autoValue && <option value={value}>{value} (not connected)</option>}
      </select>
    </Field>
  );
}

function ModelSelect({
  id,
  label,
  provider,
  value,
  projectId,
  trackRecord,
  onChange,
}: {
  id: string;
  label: string;
  provider: ProviderInfo | undefined;
  value: string | null;
  projectId?: string;
  trackRecord?: TrackRecordRole;
  onChange: (model: string | null) => void;
}) {
  const priceCue = usePriceCues();
  const models = provider?.models ?? [];
  const known = value === null || models.some((m) => m.id === value);
  // Price beside each model, so the choices can be compared without leaving the list.
  const optionLabel = (m: ProviderInfo["models"][number]) => {
    const cue = provider ? priceCue(provider.id, m.resolvedId ?? m.id) : null;
    return cue ? `${m.label} · ${cue.text}` : m.label;
  };
  return (
    <Field
      label={label}
      htmlFor={id}
      help={
        provider && (
          <ModelNote
            provider={provider}
            model={value}
            projectId={projectId}
            trackRecord={trackRecord}
          />
        )
      }
    >
      <select
        id={id}
        className={SELECT}
        value={value ?? ""}
        disabled={!provider}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">{provider ? "Provider default" : "Choose a provider first"}</option>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {optionLabel(m)}
          </option>
        ))}
        {!known && value && <option value={value}>{value}</option>}
      </select>
    </Field>
  );
}

/** The levels a model lists; with no model chosen, every level any of the provider's models lists. */
function effortOptions(provider: ProviderInfo | undefined, model: string | null) {
  const models = provider?.models ?? [];
  const chosen = model ? models.filter((m) => m.id === model) : models;
  const levels = new Set((chosen.length > 0 ? chosen : models).flatMap((m) => m.efforts));
  return EFFORT_ORDER.filter((e) => levels.has(e));
}

const EFFORT_ORDER: ReasoningEffort[] = ["minimal", "low", "medium", "high", "xhigh", "max"];

function EffortSelect({
  id,
  label,
  provider,
  model,
  value,
  onChange,
}: {
  id: string;
  label: string;
  provider: ProviderInfo | undefined;
  model: string | null;
  value: ReasoningEffort | null;
  onChange: (effort: ReasoningEffort | null) => void;
}) {
  const options = effortOptions(provider, model);
  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        className={SELECT}
        value={value ?? ""}
        disabled={!provider || options.length === 0}
        onChange={(e) => onChange((e.target.value || null) as ReasoningEffort | null)}
      >
        <option value="">Default</option>
        {options.map((e) => (
          <option key={e} value={e}>
            {e}
          </option>
        ))}
        {value && !options.includes(value) && <option value={value}>{value}</option>}
      </select>
    </Field>
  );
}
