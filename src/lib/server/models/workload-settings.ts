/**
 * Server side of the workload registry: resolve, describe and set the model for
 * each site-scope LLM role.
 *
 * Mirrors `$lib/routing/events.ts` — `resolve*` for the request path,
 * `describe*` for the picker, `set*` for the write — so the two model-selection
 * surfaces (routing profiles and workloads) behave the same way.
 *
 * The resolution order is deliberately the same everywhere:
 *   explicit setting  →  the registry's code fallback  →  the site default
 *
 * A role with `fallbackModelId: null` therefore follows the site default until
 * someone pins it, which is the state every role should be in unless there is a
 * documented reason not to.
 */
import { db } from '$lib/db';
import { openrouterModels } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import {
  getSetting,
  setSetting,
  deleteSetting,
  clearSettingsCache,
  resolveDefaultModel,
} from './settings';
import { coerceModelContext } from '$lib/constants/default-models';
import { opencodeGoTwin, withoutOpencodeGo } from '$lib/constants/opencode-go';
import { getModelCapabilities, getProviderFeatures } from './capabilities';
import {
  SITE_WORKLOADS,
  emitsImages,
  type WorkloadDef,
  type WorkloadState,
  type WorkloadSource,
} from '$lib/models/workloads';
import type { ModelContext } from './types';

/**
 * The model for one site-scope workload.
 *
 * Cheap — `getSetting` is 30s-cached — so it is safe on a request path, which
 * matters because the extraction role is called per note during ingest.
 */
export async function resolveWorkloadModel(def: WorkloadDef): Promise<ModelContext> {
  const session = await sessionModelForWorkload(def);
  if (session) return session;
  const v = await getSetting<{ provider?: string; modelId?: string } | null>(def.key);
  if (v?.modelId) return coerceModelContext({ modelId: v.modelId });
  if (def.id === 'daydream-review') return resolveChatTurnModel();
  // Unpinned, file analysis reads documents the way RAG answering does, so it
  // follows that role (which in turn follows the site default). Same rule in
  // SR-Drive and SR-Jkai-Core, which make the calls; Main holds the picker.
  if (def.id === 'drive-analysis') return resolveRagModel();
  // The backlog reader does the extraction role's job on a different input.
  // SR-Jkai-Core makes the calls; Main holds the picker.
  if (def.id === 'backlog-extract') return resolveExtractionModel();
  if (def.fallbackModelId) return coerceModelContext({ modelId: def.fallbackModelId });
  return resolveDefaultModel();
}

/**
 * The chat session's pinned model, when this role can actually run on it.
 *
 * A model chosen in the /jkai composer is meant to serve the whole session, not
 * just the reply — the tools it calls, the builds it starts, and the roles those
 * reach. This is where every site workload opts in, so the answer is the same
 * everywhere instead of being decided one call site at a time.
 *
 * Two things make it safe to put in front of the pin and the fallback:
 *
 * 1. **It is null unless the OWNER chose.** The store is only populated for a
 *    thread whose `model_pinned_by_user` is set. Every scheduled job, nightly
 *    pass, workflow run and unpinned thread has no store at all and resolves
 *    exactly as it did before.
 * 2. **It is withdrawn when the role needs something the model has not got.**
 *    `def.requires` already states each role's capability — the registry the
 *    picker filters on — so the check is the registry's own, not a second
 *    opinion about it. A text-only pin reaching the vision role does not
 *    degrade an extract, it FAILS one, and a failed extract stamps the file's
 *    hash so a later fix re-indexes nothing.
 *
 * `embeddings` can never pass, and that is deliberate rather than an oversight:
 * no chat model in the catalogue is an embedding model, and vectors from a
 * mismatched one land in a fixed-dimension column that cannot hold them.
 */
async function sessionModelForWorkload(def: WorkloadDef): Promise<ModelContext | null> {
  // A role that gates the reply rather than doing its work — see
  // `WorkloadDef.followsSessionPin`.
  if (def.followsSessionPin === false) return null;
  const { currentSessionModel } = await import('$lib/context/chat');
  const pinned = currentSessionModel();
  if (!pinned) return null;

  switch (def.requires) {
    // Chat models, which is what the picker offers — the pin is one by
    // construction. `null` is a role with no requirement at all.
    case 'tools':
    case null:
      return pinned;
    case 'image-input':
      return getModelCapabilities(pinned).image ? pinned : null;
    case 'audio-input':
      return getModelCapabilities(pinned).audio ? pinned : null;
    case 'image-output':
      return (await modelEmitsImages(pinned)) ? pinned : null;
    // See the note above: not a gate that happens to fail, a role the session
    // model is the wrong KIND of thing for.
    case 'embeddings':
      return null;
    default:
      return null;
  }
}

/** Whether the catalogue says this model emits images. False on a lookup
 *  failure — this sits on the generation path and must fall back, not throw. */
async function modelEmitsImages(ctx: ModelContext): Promise<boolean> {
  try {
    const [row] = await db
      .select({ modality: openrouterModels.modality })
      .from(openrouterModels)
      .where(eq(openrouterModels.id, ctx.modelId))
      .limit(1);
    return emitsImages(row?.modality);
  } catch (err) {
    console.warn(
      `[models] modality lookup failed for ${ctx.modelId}:`,
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

/** Look a workload up by id and resolve it. Throws on an unknown id — these are
 *  compile-time constants at every call site, so a miss is a bug, not input. */
async function resolveById(id: string): Promise<ModelContext> {
  const def = SITE_WORKLOADS.find((w) => w.id === id);
  if (!def) throw new Error(`unknown workload: ${id}`);
  return resolveWorkloadModel(def);
}

/**
 * Named resolvers — one per role, so a carve-out is visible at its call site
 * rather than implied by a bare settings key (the rule `settings.ts` sets out).
 *
 * These live here rather than in `settings.ts` to keep the import graph acyclic:
 * this module already depends on `settings.ts` for `getSetting`/`resolveDefaultModel`.
 */

/** Intel entity extraction + resolution. Two call sites, both post-reply. */
export const resolveExtractionModel = () => resolveById('extraction');

/** Adjudicating one candidate duplicate pair against its evidence. */
export const resolveResolutionModel = () => resolveById('resolution');

/** Quiz Night's question writer, one call per game. */
export const resolveGamesQuizModel = () => resolveById('games-quiz');

/** The nightly self-improvement engine's code-authoring calls. */
export const resolveSelfimproveModel = () => resolveById('selfimprove');

/** The workflow doctor's diagnosis calls. */
export const resolveDoctorModel = () => resolveById('doctor');

/**
 * Image captioning / OCR for the file index. Must accept image input.
 *
 * Order of precedence: an explicit pin in `jkai.vision.model` wins, then the
 * nightly router's `vision` assignment, then the hard-coded fallback.
 *
 * The router is consulted because this runs over every image and every scanned
 * PDF in the Drive, so the right model is "cheapest that reads the page
 * properly" — a judgement the cost-aware selector already makes nightly against
 * the live catalogue, and one a constant in the source cannot make at all. That
 * constant was `openai/gpt-4o-mini` for months, which refused one document in
 * three.
 *
 * `selectModels` filters the vision pool to models that declare image input, so
 * the assignment cannot be a text-only model. Everything still falls back to the
 * constant if the nightly run has never produced an assignment, or if reading it
 * fails — this is on the indexing path and must not throw.
 */
export async function resolveVisionModel(): Promise<ModelContext> {
  const def = SITE_WORKLOADS.find((w) => w.id === 'vision')!;
  // Ahead of the explicit pin for the same reason it is in resolveWorkloadModel:
  // a session model the owner chose serves the whole session. Gated on
  // `requires: 'image-input'`, so a text-only chat model never reaches here.
  const session = await sessionModelForWorkload(def);
  if (session) return session;
  const pinned = await getSetting<{ provider?: string; modelId?: string } | null>(def.key);
  if (pinned?.modelId) return coerceModelContext({ modelId: pinned.modelId });

  try {
    const { isRoutingEnabled, loadAssignments, loadOverrides } = await import('$lib/routing/events');
    // The kill switch means "stop letting the router choose", everywhere — not
    // just in chat. With it off, the constant answers.
    if (await isRoutingEnabled()) {
      // Overrides before assignments, matching resolveModelForProfile. The
      // routing admin page lists every profile in PROFILES, so `vision` is now
      // pinnable there; reading only the nightly assignment would accept the pin
      // in the UI and then quietly ignore it.
      const pin = (await loadOverrides()).vision;
      if (pin?.modelId) return coerceModelContext({ modelId: pin.modelId });
      const assigned = (await loadAssignments()).vision;
      if (assigned?.modelId) return coerceModelContext({ modelId: assigned.modelId });
    }
  } catch (err) {
    console.warn(`[models] vision routing lookup failed (${(err as Error).message}); using the fallback`);
  }
  return coerceModelContext({ modelId: def.fallbackModelId! });
}

/** Image GENERATION for the studio explainer images (chat-completions). */
export const resolveImageModel = () => resolveById('image');

/**
 * The `generate_image` tool's model (/images/generations).
 *
 * NOT FLUX any more: OpenRouter removed `black-forest-labs/flux-1.1-pro` and
 * the endpoint 404s for it. See DEFAULT_IMAGE_TOOL_MODEL_ID.
 *
 * Precedence: an explicit pin, then the legacy `JKAI_IMAGE_MODEL` env var, then
 * the constant. The env var is honoured HERE rather than in the constants module
 * because that module is client-importable — and it sits below the pin so that
 * setting the model from the page beats a stale variable in a `.env` nobody has
 * looked at since it was written.
 */
export async function resolveImageToolModel(): Promise<ModelContext> {
  const def = SITE_WORKLOADS.find((w) => w.id === 'image-tool')!;
  // Gated on `requires: 'image-output'` — a chat model that only emits text
  // never reaches here, so the session pin cannot turn image generation into a
  // 400 on a thread that happened to be on a text model.
  const session = await sessionModelForWorkload(def);
  if (session) return session;
  const pinned = await getSetting<{ modelId?: string } | null>(def.key);
  if (pinned?.modelId) return coerceModelContext({ modelId: pinned.modelId });
  const fromEnv = envModelFor(def);
  if (fromEnv) return coerceModelContext({ modelId: fromEnv });
  return coerceModelContext({ modelId: def.fallbackModelId! });
}

/** A role's legacy env-var model, when it declares one and it is set. Server
 *  only — `$lib/models/workloads` is client-importable and must not read
 *  `process.env`, so the registry declares the NAME and this reads the value. */
function envModelFor(def: WorkloadDef): string | null {
  if (!def.envKey) return null;
  const v = process.env[def.envKey];
  return v && v.trim() ? v.trim() : null;
}

/** RAG / file embeddings. Always OpenRouter — Codex has no embeddings endpoint. */
export const resolveEmbeddingModel = () => resolveById('embeddings');

/** Audio transcription for the @files index. Must accept audio input. */
export const resolveAudioModel = () => resolveById('audio');

/**
 * Fast research uses an explicit role selection, then the chat selection, the
 * legacy environment setting, or the site default. There is no hidden model
 * fallback.
 *
 * Provider-agnostic on purpose. This threw for any non-OpenRouter model until
 * 2026-09-07, which made Instant, Scan and Brief impossible to commission
 * whenever the site default was Codex — a state the site is routinely in. The
 * premise was wrong. `fast.ts` and `brief.ts` reach the model only through
 * `jsonCompletion` / `streamCompletion`, both of which pass an explicit id to
 * `getLLMClient` and therefore speak to the Codex bridge for a `codex/` id.
 * Exactly one call in the three tiers is OpenRouter-only — Instant's `fast`
 * grounding, which posts OpenRouter's `plugins` web-search extension. A Codex
 * model takes the `free` route there instead (`groundedRoute`), which is the
 * Codex bridge's own grounded search, so the chosen model still answers. That
 * the old guard refused a Codex model on its way to a call served BY Codex is
 * the clearest sign it was gating the wrong thing.
 */
export async function resolveResearchFastModel(): Promise<ModelContext> {
  const def = SITE_WORKLOADS.find((w) => w.id === 'research-fast')!;
  const pinned = await getSetting<{ modelId?: string } | null>(def.key);
  const { currentSessionModel } = await import('$lib/context/chat');
  const modelId = pinned?.modelId ?? currentSessionModel()?.modelId ?? envModelFor(def);
  return modelId ? coerceModelContext({ modelId }) : resolveDefaultModel();
}

/** The unbudgeted Investigation tier. Follows the site default until pinned. */
export const resolveResearchDeepModel = () => resolveById('research-deep');

/** The autonomous builder — pi runs and the orchestrator planner. Pi cannot use
 *  OpenCode Go (see `piInvocation`), so a Go pick is stamped on the build as the
 *  OpenRouter model that really runs it, and priced as that. */
export const resolveBuilderModel = async () => withoutOpencodeGo(await resolveById('builder'));

/**
 * The adversary that judges a development candidate against its criteria.
 *
 * Resolved at assessment time, never stamped on the build row, for the same
 * reason `design-review` is: a bad reviewer should be fixable while the run
 * that needs it is still going. `developmentAssessorModel` in
 * `$lib/jkai/development-review.server` is what actually calls it, and it
 * refuses to run on the same model id the build is using.
 */
export const resolveDevelopmentAssessorModel = () => resolveById('development-assessor');

/**
 * The studio build's visual design review. Must accept images.
 *
 * Deliberately resolved at review time rather than read off the build row.
 * `builder` is stamped onto `jkai_builds.model_id` at creation, so moving it
 * only reaches new builds; this role has no such column, which means changing
 * it takes effect on the next iteration of a build already in flight — the
 * point being that you can fix a studio build's design review while the build
 * that needs it is still running.
 */
export const resolveDesignReviewModel = () => resolveById('design-review');

/** Unattended heartbeat turns. */
export const resolveHeartbeatModel = () => resolveById('heartbeat');

/** The scheduled daily briefing. */
export const resolveBriefingModel = () => resolveById('briefing');

/** The blog editor assistant, auto-review and claim checks. */
export const resolveBlogModel = () => resolveById('blog');

/** Chat history compression and memory review. */
export const resolveChatMaintenanceModel = () => resolveById('chat-maintenance');

/** The per-turn context router in front of every /jkai reply. Ignores the session pin. */
export const resolveContextRouterModel = () => resolveById('context-router');

/**
 * The WhatsApp group engine. OpenRouter only, at every step: a pin, then the
 * router's `general` choice, then the site's alternative OpenRouter model,
 * then the constant — each skipped if it is a Codex model, because group text
 * is untrusted and a Codex agent runs as a CLI on the host.
 */
export async function resolveWhatsAppGroupModel(): Promise<ModelContext> {
  const def = SITE_WORKLOADS.find((w) => w.id === 'whatsapp-group')!;
  const ok = (ctx: ModelContext | null | undefined): ctx is ModelContext => !!ctx && ctx.provider === 'openrouter';
  const pinned = await getSetting<{ modelId?: string } | null>(def.key).catch(() => null);
  if (pinned?.modelId) {
    const ctx = coerceModelContext({ modelId: pinned.modelId });
    if (ok(ctx)) return ctx;
  }
  try {
    const { isRoutingEnabled, resolveModelForProfile } = await import('$lib/routing/events');
    if (await isRoutingEnabled()) {
      const r = await resolveModelForProfile('general');
      if (r.source !== 'default') {
        const ctx = coerceModelContext({ modelId: r.modelId });
        if (ok(ctx)) return ctx;
      }
    }
  } catch (err) {
    console.warn(`[models] whatsapp-group routing lookup failed (${(err as Error).message}); falling back`);
  }
  const { resolveChatAltOpenRouterModel } = await import('./settings');
  const alt = await resolveChatAltOpenRouterModel().catch(() => null);
  if (alt) {
    const ctx = coerceModelContext({ modelId: alt.modelId });
    if (ok(ctx)) return ctx;
  }
  return coerceModelContext({ modelId: def.fallbackModelId! });
}

/** Intel's read side: preprocessing, briefs, recall and conflation repair. */
export const resolveIntelAnalysisModel = () => resolveById('intel-analysis');

/** The notebook's scan / brief passes. */
export const resolveNotebookModel = () => resolveById('notebook');

/**
 * The model a NEW jkai conversation is opened on.
 *
 * Separate from `resolveDefaultModel()` on purpose. A conversation stamps this
 * value at creation and keeps it for life, so this is not "what chat runs on"
 * so much as "what the next thread will start on" — and until it had a key of
 * its own the only way to move chat was to move the site default, which drags
 * every unpinned background role along with it.
 */
export const resolveChatTurnModel = () => resolveById('chat');

/**
 * The model a hands-free answer (Siri, the Action Button, the Watch) runs on.
 * Resolved per turn, never stamped on the Quick answers thread, so moving it
 * moves the next spoken answer.
 */
export const resolveVoiceModel = () => resolveById('jkai.voice');

/**
 * The model a canvas LLM node runs on when its own `config.model` is blank.
 *
 * Resolved per run rather than stamped, so a change here reaches existing
 * workflows. A node that names its own model still wins — see `resolveLLMClient`.
 */
export const resolveWorkflowNodeModel = () => resolveById('workflow-node');

/** The daydream reviewer. Drives tools; see the registry entry on the caps. */
export const resolveDaydreamReviewModel = () => resolveById('daydream-review');

/** The notebook's note reviewer — decides what to look up, not what to say. */
export const resolveNoteReviewModel = () => resolveById('notebook-review');

/** The study chats and authoring aids on /projects. */
export const resolveProjectChatModel = () => resolveById('project-chat');

/** Route interpretation on /trails. */
export const resolveTrailsModel = () => resolveById('trails');

/** The landing page's rotating hero titles. */
export const resolveLandingModel = () => resolveById('landing');

/** A delegated sub-agent that names no model of its own. */
export const resolveDelegationModel = () => resolveById('delegation');

/** RAG answer synthesis. NOT the embedding model — see `resolveEmbeddingModel`. */
export const resolveRagModel = () => resolveById('rag');

/** /drive file analysis — summary, document type and facts (`file_analyses`). */
export const resolveDriveAnalysisModel = () => resolveById('drive-analysis');

/** Canvas edge field-mapping proposals. */
export const resolveMappingModel = () => resolveById('mapping');

/** Health narratives and hero copy. */
export const resolveHealthModel = () => resolveById('health');

/** Release-log summaries. */
export const resolveReleasesModel = () => resolveById('releases');

/** The admin tool-usage audit's suggestions. */
export const resolveToolSuggestionsModel = () => resolveById('tool-suggestions');

function sourceFor(def: WorkloadDef, set: string | null): WorkloadSource {
  if (set) return 'pinned';
  if (envModelFor(def)) return 'env';
  return def.fallbackModelId ? 'code' : 'default';
}

/** Every site workload's set / effective model, for the picker and the audit. */
export async function describeSiteWorkloads(): Promise<WorkloadState[]> {
  const siteDefault = await resolveDefaultModel();
  const chatDefault = await resolveChatTurnModel();
  // Drive analysis follows RAG answering when unpinned (`resolveWorkloadModel`).
  const ragDefault = await resolveRagModel();
  const extractionDefault = await resolveExtractionModel();
  const stored = await Promise.all(
    SITE_WORKLOADS.map((w) =>
      getSetting<{ modelId?: string } | null>(w.key).then((v) => v?.modelId ?? null),
    ),
  );

  return SITE_WORKLOADS.map((def, i) => {
    const setModelId = stored[i];
    // Same order as `resolveImageToolModel`: pin, then the legacy env var, then
    // the code fallback. Reading them in different orders is how the page ends
    // up naming a model nothing is running.
    const chosen =
      setModelId ?? envModelFor(def) ?? (def.id === 'daydream-review'
        ? chatDefault.modelId
        : def.id === 'drive-analysis'
          ? ragDefault.modelId
          : def.id === 'backlog-extract'
            ? extractionDefault.modelId
            : def.fallbackModelId ?? siteDefault.modelId);
    const effectiveModelId = def.id === 'builder' ? opencodeGoTwin(chosen) : chosen;
    return {
      id: def.id,
      scope: def.scope,
      label: def.label,
      blurb: def.blurb,
      key: def.key,
      reason: def.reason,
      requires: def.requires,
      catalogue: def.catalogue,
      setModelId,
      effectiveModelId,
      source: sourceFor(def, setModelId),
      divergesFromDefault: effectiveModelId !== siteDefault.modelId,
    };
  });
}

/**
 * Why `modelId` cannot serve `def`, or null if it can.
 *
 * Refused at SAVE time rather than call time on purpose. The failure this
 * prevents is not a crash — it is a plausible wrong answer: a text-only model
 * handed an image request answers the prompt and ignores the picture, and the
 * caption reads fine until you compare it with the file.
 *
 * Where the catalogue cannot answer the question, this returns null rather than
 * guessing. A guard that blocks on missing data would make the embeddings role
 * unsettable, since OpenRouter's feed carries no embedding models at all.
 */
export async function workloadBlockReason(
  def: WorkloadDef,
  modelId: string,
): Promise<string | null> {
  const ctx = coerceModelContext({ modelId });
  if (def.id === 'builder' && ctx.provider === 'opencode-go') {
    return `Builds cannot use OpenCode Go. Pick ${opencodeGoTwin(modelId)}, the same model on OpenRouter.`;
  }

  switch (def.requires) {
    case 'tools':
      return getProviderFeatures(ctx.provider).tools
        ? null
        : `${ctx.provider} cannot pass tool schemas, which ${def.label} needs.`;

    case 'embeddings':
      return getProviderFeatures(ctx.provider).embeddings
        ? null
        : `${ctx.provider} has no embeddings endpoint. Use an OpenRouter model for ${def.label}.`;

    case 'image-input':
      return getModelCapabilities(ctx).image
        ? null
        : `${modelId} cannot accept images, so it cannot serve ${def.label}. It would answer the prompt and ignore the picture.`;

    case 'openrouter':
      return ctx.provider === 'openrouter'
        ? null
        : `${def.label} streams through OpenRouter directly, so a ${ctx.provider} model cannot serve it — the id would be sent to the wrong endpoint.`;

    case 'audio-input':
      return getModelCapabilities(ctx).audio
        ? null
        : `${modelId} cannot accept audio, so it cannot serve ${def.label}.`;

    case 'image-output': {
      if (ctx.provider === 'codex') {
        return `Codex cannot return an image, so it cannot serve ${def.label}.`;
      }
      if (ctx.provider === 'opencode-go') {
        return `OpenCode Go cannot return an image, so it cannot serve ${def.label}.`;
      }
      const [row] = await db
        .select({ modality: openrouterModels.modality })
        .from(openrouterModels)
        .where(eq(openrouterModels.id, modelId))
        .limit(1);
      // Not in the catalogue → unknown, not disproven. `flux-1.1-pro` is a real
      // image model OpenRouter's /models feed omits, and blocking it here would
      // refuse the value the site already ships with.
      if (!row) return null;
      return emitsImages(row.modality)
        ? null
        : `${modelId} does not emit images (modality ${row.modality ?? 'unknown'}), so it cannot serve ${def.label}.`;
    }

    case null:
      return null;
  }
}

/**
 * Pin a workload to a model, or clear the pin with `null`.
 *
 * Clearing hands the role back to its code fallback if it has one, and to the
 * site default if it does not — the same "unset means follow" semantics the
 * routing pins use.
 */
export async function setWorkloadModel(
  def: WorkloadDef,
  modelId: string | null,
): Promise<void> {
  if (modelId === null) {
    // Delete, not a null write — see deleteSetting: the column is jsonb NOT NULL.
    await deleteSetting(def.key);
  } else {
    await setSetting(def.key, coerceModelContext({ modelId }));
  }
  clearSettingsCache();
}
