/**
 * DatasetDetail — the right panel of the Datasets page for one dataset.
 *
 * Replaces the old per-dataset card layout; the behaviour is the card's:
 * same actions, handlers, API calls, modals and role rules. The page mounts
 * this with `key={dataset.id}` so local state (quick labels, open modals)
 * always belongs to the selected dataset.
 *
 * Custom clickable surfaces are div[role=button], not <button>: a global
 * `button { all: unset }` rule from a dependency strips <button> styling.
 */

import {
  useCallback,
  useEffect,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button, Popover, Tooltip, message } from "antd";
import {
  CheckSquareOutlined,
  FolderAddOutlined,
  InfoCircleOutlined,
  LoadingOutlined,
  RightOutlined,
  ScissorOutlined,
  SettingOutlined,
  SoundOutlined,
  TableOutlined,
  ThunderboltOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import type { Dataset, IngestJob, QuickLabel } from "../../types";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useEmbeddingOptions } from "../../hooks/useEmbeddingOptions";
import { labelSharingApi } from "../../services/labelSharingApi";
import {
  fetchAllDatasets,
  fetchReferenceDatasets,
} from "../../redux/features/datasetSlice";
import { getAllDatasetAnnotationStats } from "../../redux/features/annotationSlice";
import { usePhaseConfig } from "../../studyPhases";
import { getAllEmbeddingMethods } from "../../redux/features/embeddingSlice";
import { GenerateEmbeddings } from "../GenerateEmbeddings";
import { EmbeddingProgressPanel } from "../EmbeddingProgressPanel";
import { ScanProgressPanel } from "../ScanProgressPanel";
import { IngestProgressPanel } from "../IngestProgressPanel";
import { EmbeddingFailuresNotice } from "../EmbeddingFailuresNotice";
import { AddRecordingsModal } from "../AddRecordingsModal";
import { DatasetReferencePools } from "../DatasetReferencePools";
import { DatasetRetrainThresholdSettings } from "../DatasetRetrainThresholdSettings";
import {
  getCachedQuickLabels,
  loadQuickLabels,
  setCachedQuickLabels,
} from "./quickLabelsCache";
import { DatasetQuickLabelsModal } from "../DatasetQuickLabelsModal";
import { DatasetMetadataModal } from "../DatasetMetadataModal";
import { ImportAnnotationsModal } from "../ImportAnnotationsModal";
import { ExportAnnotationPanel } from "../ExportAnnotation";
import { useDatasetJobs } from "./datasetJobsContext";
import { EmbeddingModelsList } from "./EmbeddingModelsList";
import { AnnotateModelControl } from "./AnnotateModelControl";
import {
  SnippetBreakdownPopover,
  type SnippetBreakdownView,
} from "./SnippetBreakdownPopover";
import { useSnippetBreakdown } from "./useSnippetBreakdown";
import { TILE_HEADER_CLASS, TileActionButton } from "./TileActionButton";
import {
  DATASET_STATUS_META,
  DISABLED_ACTION_CLASS,
  formatPercent,
  getDatasetStatus,
} from "../../utils/datasetStatus";
import {
  dedupeEmbeddingOptions,
  readyEmbeddingModelCount,
} from "../../utils/embeddingOptions";

type Props = {
  dataset: Dataset;
};

/** Keyboard activation for div[role=button] surfaces. */
const activateOnKey = (fn: () => void) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fn();
  }
};

/**
 * Section heading. An optional `hint` is not printed on the page: it sits
 * behind a small info icon and shows in the app's standard Tooltip (the same
 * dark bubble as every other hover hint), on hover, click or keyboard.
 */
const SectionLabel = ({
  children,
  hint,
}: {
  children: ReactNode;
  hint?: string;
}) => (
  <div className="mb-3 flex items-center gap-1.5">
    <h3 className="m-0 text-fs-11 font-semibold uppercase tracking-wider text-slate-500 font-ibm-sans">
      {children}
    </h3>
    {hint && (
      <Tooltip title={hint} trigger={["hover", "click"]}>
        <span
          role="button"
          tabIndex={0}
          aria-label="More information"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.currentTarget.click();
            }
          }}
          className="inline-flex cursor-pointer text-sm text-slate-400 transition-colors hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          <InfoCircleOutlined />
        </span>
      </Tooltip>
    )}
  </div>
);

const TileLabel = ({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) => (
  <p className="m-0 flex items-center gap-2 whitespace-nowrap text-fs-11 font-semibold uppercase tracking-wider text-slate-600 font-ibm-sans">
    <span className="text-slate-500">{icon}</span>
    {children}
  </p>
);

/** Centered stat tile: small icon + label above a large number. */
const StatTile = ({
  icon,
  label,
  valueClass = "text-slate-800",
  children,
  footer,
}: {
  icon: ReactNode;
  label: string;
  valueClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}) => (
  <div className="flex h-full flex-col items-center justify-center rounded-lg bg-slate-50 px-3 py-3.5 text-center">
    <p className="m-0 flex items-center justify-center gap-1.5 text-xs text-slate-600">
      {icon}
      {label}
    </p>
    <div
      className={`mt-1 min-h-8 whitespace-nowrap text-2xl font-semibold leading-8 font-ibm-mono ${valueClass}`}
    >
      {children}
    </div>
    {footer}
  </div>
);

/**
 * Columns follow the panel's own width (container queries), not the screen:
 * the panel's width depends on the list beside it. Tiles go side by side only
 * once each has room for its header (label plus a named action button), so the
 * button text never has to wrap or shrink to an icon. A single tile spans the
 * row; with an odd number of tiles in two columns the last one spans the row.
 */
const SETUP_COLS: Record<number, string> = {
  1: "",
  2: "@2xl:grid-cols-2",
  3: "@2xl:grid-cols-2 @2xl:[&>:last-child:nth-child(odd)]:col-span-2 @5xl:grid-cols-3 @5xl:[&>:last-child:nth-child(odd)]:col-span-1",
};

/**
 * Data & tools tiles: three across once the panel is wide enough for each
 * tile's icon and text, two on medium widths (an odd last tile spans the row).
 */
const TOOL_COLS: Record<number, string> = {
  2: "@2xl:grid-cols-2",
  3: "@2xl:grid-cols-2 @2xl:[&>:last-child:nth-child(odd)]:col-span-2 @4xl:grid-cols-3 @4xl:[&>:last-child:nth-child(odd)]:col-span-1",
};

export const DatasetDetail: React.FC<Props> = ({ dataset }) => {
  const { datasetAnnotations } = useAppSelector((state) => state.annotation);
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const phase = usePhaseConfig();
  const { user } = useAppSelector((state) => state.auth);
  const isAdmin = user?.role === "admin";
  // Reference pools are training data only: no annotation entry points.
  const isReference = !!dataset.is_reference;

  const jobs = useDatasetJobs(dataset);
  const status = getDatasetStatus(dataset, jobs);
  const statusMeta = DATASET_STATUS_META[status];
  // Bumped after the embedding model is changed on this card.
  const [optionsRevision, setOptionsRevision] = useState(0);
  // Also reloads reference pools' state for each model (embedding progress).
  const refreshEmbeddingOptions = useCallback(
    () => setOptionsRevision((n) => n + 1),
    [],
  );
  const embeddingOptions = useEmbeddingOptions(
    Number(dataset.id),
    `${jobs.running}-${optionsRevision}`,
  );
  const readyModels = readyEmbeddingModelCount(embeddingOptions);
  // Optional shared-label review: pending suggestions per set of clips, for a
  // quiet hint by the model control. Only with several models, and only where
  // the phase offers the review.
  const showSharingHints =
    !isReference &&
    status === "ready" &&
    readyModels > 1 &&
    !!phase.ui.showLabelSharingReview;
  const [pendingBySnippetSet, setPendingBySnippetSet] = useState<Record<
    string,
    number
  > | null>(null);
  useEffect(() => {
    if (!showSharingHints) return;
    let cancelled = false;
    labelSharingApi
      .getSummary(Number(dataset.id))
      .then((s) => {
        if (!cancelled) setPendingBySnippetSet(s.pending_by_snippet_set);
      })
      .catch(() => {
        // Older backends have no label sharing: no hint.
        if (!cancelled) setPendingBySnippetSet(null);
      });
    return () => {
      cancelled = true;
    };
  }, [showSharingHints, dataset.id, optionsRevision]);
  const reviewHref = `/annotate?dataset_id=${dataset.id}&phase=${phase.id}&review=1`;
  const snippetBreakdown = useSnippetBreakdown(Number(dataset.id));
  // Every model on the server, so the status popup can list those not generated here.
  const embeddingMethods = useAppSelector((s) => s.embedding.embeddingMethods);
  const hasEmbeddingMethods = embeddingMethods !== null;
  useEffect(() => {
    if (!hasEmbeddingMethods) void dispatch(getAllEmbeddingMethods());
  }, [dispatch, hasEmbeddingMethods]);

  // Starts from the copy the page loaded before it appeared (see above).
  const [quickLabels, setQuickLabels] = useState<QuickLabel[]>(
    () => getCachedQuickLabels(Number(dataset.id)) ?? [],
  );
  const [quickLabelsLoaded, setQuickLabelsLoaded] = useState(
    () => getCachedQuickLabels(Number(dataset.id)) !== undefined,
  );
  const [managingLabels, setManagingLabels] = useState(false);
  const [managingMetadata, setManagingMetadata] = useState(false);
  const [importingAnnotations, setImportingAnnotations] = useState(false);
  const [addingRecordings, setAddingRecordings] = useState(false);

  // Reference datasets live in their own list, so refresh the one this is in.
  const refetchDatasets = () =>
    dispatch(isReference ? fetchReferenceDatasets() : fetchAllDatasets());

  useEffect(() => {
    loadQuickLabels(Number(dataset.id)).then((labels) => {
      setQuickLabels(labels);
      setQuickLabelsLoaded(true);
    });
  }, [dataset.id]);

  const handleStartAL = () => {
    navigate(`/annotate?dataset_id=${dataset.id}&phase=${phase.id}`);
  };

  const openFiles = () => navigate(`/datasets/${dataset.id}/files`);

  const handleIngestStarted = (job: IngestJob, attached: boolean) => {
    jobs.setStartedIngestJobId(job.job_id);
    if (attached) {
      message.info(`A job is already running for ${dataset.name}; showing it`);
    } else if (job.mode === "retry_failed") {
      message.info(`Retrying failed recordings for ${dataset.name}`);
    } else {
      message.info(`Adding recordings to ${dataset.name}`);
    }
    // Picks up `active_ingest_job`, so the progress survives a refresh.
    refetchDatasets();
  };

  const datasetTypeLabel = (dataset.dataset_type ?? "PAM").replaceAll("_", " ");

  // Recordings with location + date + time, shown on the Metadata tile. Null
  // when the backend didn't compute it or there are no recordings.
  const metadataCoverage = (() => {
    const total = dataset.recording_count ?? 0;
    const withMeta = dataset.recordings_with_metadata;
    if (withMeta == null || total <= 0) return null;
    const complete = withMeta >= total;
    // Floor so a partial dataset never reads as 100%.
    return {
      complete,
      percent: complete ? 100 : Math.floor((withMeta / total) * 100),
    };
  })();

  // Snippets only exist once embeddings are generated, so before that the
  // counts are 0 rather than loading. The stats list may also predate a new
  // dataset's scan and not include it at all.
  const noSnippetsYet =
    status === "scanning" ||
    status === "processing" ||
    status === "scan_failed" ||
    status === "not_found";
  const stats =
    datasetAnnotations?.datasets?.find(
      (d) => Number(d.dataset_id) === Number(dataset.id),
    ) ??
    (noSnippetsYet ? { total_snippets: 0, annotated_snippets: 0 } : undefined);
  const statsReady = stats != null;

  const statPlaceholder = (
    <span className="inline-block h-6 w-20 rounded bg-gray-200 align-middle" />
  );

  // With several models the snippet totals add up all of them: each tile
  // explains its own number by model.
  const activeModelCount = dedupeEmbeddingOptions(embeddingOptions).filter(
    (o) => o.status !== "failed",
  ).length;
  const showSnippetBreakdown =
    !isReference &&
    activeModelCount > 1 &&
    statsReady &&
    stats.total_snippets > 0;
  const withSnippetBreakdown = (
    view: SnippetBreakdownView,
    tile: ReactNode,
    ariaLabel: string,
  ) =>
    showSnippetBreakdown ? (
      <SnippetBreakdownPopover
        view={view}
        breakdown={snippetBreakdown.data}
        failed={snippetBreakdown.failed}
        onOpen={snippetBreakdown.load}
        options={embeddingOptions}
        recordingCount={dataset.recording_count ?? 0}
        showSharing={!!phase.ui.showLabelSharingReview}
        reviewHref={reviewHref}
        ariaLabel={ariaLabel}
      >
        {tile}
      </SnippetBreakdownPopover>
    ) : (
      tile
    );

  const annotatedPct =
    statsReady && stats.total_snippets > 0
      ? Math.min(100, (stats.annotated_snippets / stats.total_snippets) * 100)
      : 0;

  // Non-admins cannot generate embeddings; admins get the button instead.
  const missingEmbeddingsNote =
    "Please ask Admin / Team owner to generate embeddings for the dataset.";
  const statusTooltip =
    status === "not_found" && !isAdmin
      ? missingEmbeddingsNote
      : statusMeta.hint;

  const statusPillClass = `inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.badge}`;
  const statusDot = (
    <span
      aria-hidden="true"
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${statusMeta.dot}`}
    />
  );

  const canManage = isAdmin || user?.role === "team_owner";
  // Adding recordings needs embeddings: new files are embedded and scored
  // like the existing ones. Not while another job changes the dataset.
  const showAddRecordings = canManage && !!dataset.is_ready_for_feed;
  // First embeddings, or another model on a dataset that already has them.
  const showGenerateEmbeddings =
    isAdmin &&
    (status === "not_found" || (!!dataset.is_ready_for_feed && !isReference));
  const addRecordingsBusy =
    (jobs.ingestRunning && !jobs.ingestStalled) ||
    jobs.running ||
    jobs.scanning;
  const setupHint = "Settings used when annotating this dataset.";

  // Quick labels, the auto-retrain threshold for admins and team owners, and
  // reference pools for admins. Reference datasets have no setup tiles.
  const setupTileCount = !isReference
    ? 1 + (canManage ? 1 : 0) + (isAdmin ? 1 : 0)
    : 0;
  // Several finished models: admins and team owners pick the one Annotate uses.
  const canPickModel = canManage && !isReference && readyModels > 1;

  const chips = quickLabels.slice(0, 5);

  return (
    <div className="@container overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Header */}
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0 flex-1 basis-72">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <h2 className="m-0 min-w-0 break-words text-xl font-bold font-ibm-mono text-slate-900 sm:text-2xl">
                {dataset.name}
              </h2>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {datasetTypeLabel}
              </span>
              {isReference && (
                <Tooltip title="Reference pool: labelled training data for linked datasets. Not annotated directly.">
                  <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700">
                    Reference
                  </span>
                </Tooltip>
              )}
              {/* Status pill, tinted by state; the dot matches the list and legend. */}
              {status === "ready" && embeddingOptions.length > 0 ? (
                <Popover
                  content={
                    <EmbeddingModelsList
                      options={embeddingOptions}
                      methods={embeddingMethods ?? []}
                      canGenerate={isAdmin}
                    />
                  }
                  placement="bottomLeft"
                  arrow={false}
                  trigger={["hover", "focus"]}
                >
                  <span tabIndex={0} className={statusPillClass}>
                    {statusDot}
                    {statusMeta.label}
                    {readyModels > 1 && ` · ${readyModels} models`}
                  </span>
                </Popover>
              ) : (
                <Tooltip title={statusTooltip}>
                  <span className={statusPillClass}>
                    {statusDot}
                    {statusMeta.label}
                  </span>
                </Tooltip>
              )}
            </div>
            <p className="m-0 mt-1 text-sm text-slate-500 font-ibm-sans">
              {dataset.description?.trim() ? dataset.description : "—"}
            </p>
            {!isReference && status === "ready" && (
              <AnnotateModelControl
                dataset={dataset}
                options={embeddingOptions}
                canPick={canPickModel}
                pendingBySnippetSet={
                  showSharingHints ? pendingBySnippetSet : null
                }
                reviewHref={reviewHref}
                isAdmin={isAdmin}
                onRefreshOptions={refreshEmbeddingOptions}
                onSaved={() => {
                  setOptionsRevision((n) => n + 1);
                  refetchDatasets();
                }}
              />
            )}
            {!isAdmin && status === "not_found" && (
              <p className="m-0 mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                <InfoCircleOutlined />
                {missingEmbeddingsNote}
              </p>
            )}
            {isReference && (
              <p className="m-0 mt-2 text-xs text-gray-500">
                Label file:{" "}
                <code className="text-gray-700">
                  {dataset.reference_metadata_path ||
                    `${dataset.source_uri}/pam_metadata.csv`}
                </code>
              </p>
            )}
          </div>

          {(!isReference ||
            showGenerateEmbeddings ||
            showAddRecordings) && (
            <div className="flex w-full shrink-0 flex-wrap items-center gap-2.5 sm:w-auto">
              {/* Generate Embeddings (admin only): the first model, then any others. */}
              {showGenerateEmbeddings && (
                <GenerateEmbeddings
                  dataset={dataset}
                  running={jobs.running}
                  onStarted={jobs.setStartedJobId}
                  scanning={jobs.scanning}
                  scanFailed={jobs.scanFailed}
                  size="large"
                />
              )}
              {showAddRecordings && (
                <Button
                  size="large"
                  className={DISABLED_ACTION_CLASS}
                  icon={
                    jobs.ingestRunning && !jobs.ingestStalled ? (
                      <LoadingOutlined />
                    ) : (
                      <FolderAddOutlined />
                    )
                  }
                  disabled={addRecordingsBusy}
                  onClick={() => setAddingRecordings(true)}
                  title={
                    jobs.ingestStalled
                      ? "The current job looks stuck; starting again replaces it"
                      : "Add new audio files from the server folder to this dataset"
                  }
                >
                  {jobs.ingestStalled
                    ? "Restart adding recordings"
                    : jobs.ingestRunning
                      ? "Adding recordings…"
                      : "Add recordings"}
                </Button>
              )}
              {/* Classic "Generate Feed" (GenerateFeedModal) stays hidden. */}
              {!isReference && (
                <Button
                  type="primary"
                  size="large"
                  style={{
                    backgroundColor: "#1e40af",
                    borderColor: "#1e40af",
                    color: "#fff",
                  }}
                  className={DISABLED_ACTION_CLASS}
                  disabled={!dataset.is_ready_for_feed}
                  title={dataset.is_ready_for_feed ? undefined : "Embeddings aren't ready yet"}
                  onClick={handleStartAL}
                >
                  Annotate
                </Button>
              )}
            </div>
          )}
        </div>

        {jobs.activeScan != null && (
          <div className="mt-4">
            <ScanProgressPanel
              progress={jobs.scanProgress}
              etaSeconds={jobs.scanEtaSeconds}
              isRescan={(dataset.recording_count ?? 0) > 0}
            />
          </div>
        )}

        {jobs.activeJobId != null && (
          <div className="mt-4">
            <EmbeddingProgressPanel
              progress={jobs.embeddingProgress}
              etaSeconds={jobs.etaSeconds}
              recordingCount={dataset.recording_count}
            />
          </div>
        )}

        {(jobs.ingestRunning || jobs.finishedIngestJob) && (
          <div className="mt-4">
            <IngestProgressPanel
              job={jobs.shownIngestJob}
              onUploadMetadata={
                isReference ? undefined : () => setManagingMetadata(true)
              }
              onDismiss={
                jobs.ingestRunning ? undefined : jobs.dismissFinishedIngest
              }
            />
          </div>
        )}

        {/* From the dataset itself, so it survives a refresh; hidden while a job runs. */}
        {!jobs.ingestRunning &&
          (dataset.embedding_failures?.recordings ?? 0) > 0 && (
            <div className="mt-4">
              <EmbeddingFailuresNotice
                dataset={dataset}
                counts={dataset.embedding_failures!}
                canManage={canManage}
                busy={jobs.ingestRunning}
                onRetryStarted={handleIngestStarted}
                onDismissed={refetchDatasets}
              />
            </div>
          )}

        {/* Stats */}
        <div className="mt-5 grid grid-cols-1 gap-3 @lg:grid-cols-2 @lg:[&>:last-child:nth-child(odd)]:col-span-2 @3xl:grid-cols-3 @3xl:[&>:last-child:nth-child(odd)]:col-span-1">
          <Tooltip title="Tap to view files">
            <div
              role="link"
              tabIndex={0}
              aria-label={`View audio files of ${dataset.name}`}
              onClick={openFiles}
              onKeyDown={activateOnKey(openFiles)}
              className="cursor-pointer rounded-lg transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <StatTile icon={<SoundOutlined />} label="Audio files">
                {dataset.recording_count?.toLocaleString()}
              </StatTile>
            </div>
          </Tooltip>
          {withSnippetBreakdown(
            "snippets",
            <StatTile
              icon={<ScissorOutlined />}
              label="Total snippets"
              footer={
                showSnippetBreakdown ? (
                  <span className="mt-0.5 border-b border-dotted border-slate-400 text-fs-11 leading-3.5 text-slate-600">
                    across {activeModelCount} models
                  </span>
                ) : undefined
              }
            >
              {statsReady
                ? stats.total_snippets.toLocaleString()
                : statPlaceholder}
            </StatTile>,
            `Total snippets of ${dataset.name}, by model`,
          )}
          {withSnippetBreakdown(
            "annotated",
            <StatTile
              icon={<CheckSquareOutlined />}
              label="Annotated snippets"
              valueClass="text-emerald-700"
              // The track is always there (the fill only grows once the counts
              // arrive), so the tile has the same height before and after loading.
              footer={
                <div
                  className="mt-1 h-1 w-3/5 overflow-hidden rounded-full bg-slate-200"
                  title={
                    statsReady
                      ? formatPercent(
                          stats.annotated_snippets,
                          stats.total_snippets,
                        )
                      : undefined
                  }
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{
                      width: `${annotatedPct > 0 ? Math.max(annotatedPct, 1.5) : 0}%`,
                    }}
                  />
                </div>
              }
            >
              {statsReady
                ? `${stats.annotated_snippets.toLocaleString()} / ${stats.total_snippets.toLocaleString()}`
                : statPlaceholder}
            </StatTile>,
            `Annotated snippets of ${dataset.name}, by model`,
          )}
        </div>
      </div>

      {/* Annotation setup */}
      {setupTileCount > 0 && (
        <div className="border-t border-slate-100 px-5 py-5 sm:px-6">
          <SectionLabel hint={setupHint}>Annotation setup</SectionLabel>
          <div
            className={`grid grid-cols-1 items-stretch gap-3 ${SETUP_COLS[setupTileCount]}`}
          >
            {!isReference && (
              <div className="h-full rounded-lg border border-slate-200 bg-white px-4 py-3.5">
                <div className={TILE_HEADER_CLASS}>
                  <div className="flex min-w-0 items-center gap-2">
                    <TileLabel icon={<ThunderboltOutlined />}>
                      Quick labels
                    </TileLabel>
                    {quickLabels.length > 0 && (
                      <span className="rounded-full bg-slate-100 px-1.5 py-px text-fs-10 font-semibold text-slate-600">
                        {quickLabels.length}
                      </span>
                  )}
                </div>
                <TileActionButton
                  icon={<SettingOutlined />}
                  onClick={() => setManagingLabels(true)}
                >
                  Manage
                </TileActionButton>
              </div>
              <div className="mt-3 flex min-h-[52px] flex-wrap content-start items-start gap-1.5">
                {chips.map((l) => (
                  <span
                    key={l.taxon_id}
                    className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-fs-11 font-medium leading-none text-slate-700"
                  >
                    {l.display_name}
                  </span>
                ))}
                {quickLabels.length > 5 && (
                  <Tooltip
                    title={quickLabels
                      .slice(5)
                      .map((l) => l.display_name)
                      .join(", ")}
                  >
                    <span className="inline-flex cursor-default items-center rounded-md bg-blue-50 px-2 py-1 text-fs-11 font-medium leading-none text-blue-600">
                      +{quickLabels.length - 5} more
                    </span>
                  </Tooltip>
                )}
                {quickLabelsLoaded && quickLabels.length === 0 && (
                  <span className="text-xs text-slate-400">
                    No quick labels yet
                  </span>
                )}
              </div>
            </div>
          )}

          {!isReference && canManage && (
            <DatasetRetrainThresholdSettings dataset={dataset} />
          )}

          {!isReference && isAdmin && (
            <DatasetReferencePools dataset={dataset} />
          )}
        </div>
      </div>
      )}

      {/* Data & tools */}
      {!isReference && (
        <div className="border-t border-slate-100 px-5 py-5 sm:px-6">
          <SectionLabel>Data &amp; tools</SectionLabel>
          <div
            className={`grid grid-cols-1 items-stretch gap-3 ${TOOL_COLS[canManage ? 3 : 2]}`}
          >
            <ExportAnnotationPanel
              datasetId={dataset.id}
              disabled={!statsReady || stats.annotated_snippets < 1}
              annotated={statsReady ? stats.annotated_snippets : null}
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => setManagingMetadata(true)}
              onKeyDown={activateOnKey(() => setManagingMetadata(true))}
              title="Download the metadata template or upload metadata for this dataset's recordings"
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3.5 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <TableOutlined />
              </span>
              <div className="min-w-0 flex-1">
                <p className="m-0 text-sm font-semibold text-slate-900 font-ibm-sans">
                  Metadata
                </p>
                <p className="m-0 text-xs text-slate-500 font-ibm-sans">
                  Per-file details for{" "}
                  {(dataset.recording_count ?? 0).toLocaleString()} recordings
                  {metadataCoverage && (
                    <span
                      className={
                        metadataCoverage.complete
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }
                      title="Recordings with location, date and time"
                    >
                      {" "}
                      · {metadataCoverage.percent}% complete
                    </span>
                  )}
                </p>
              </div>
              <RightOutlined className="text-slate-400" />
            </div>
            {canManage && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setImportingAnnotations(true)}
                onKeyDown={activateOnKey(() => setImportingAnnotations(true))}
                title="Add annotations to this dataset from an exported CSV or JSON file"
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3.5 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-500"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <UploadOutlined />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-sm font-semibold text-slate-900 font-ibm-sans">
                    Import annotations
                  </p>
                  <p className="m-0 text-xs text-slate-500 font-ibm-sans">
                    Add labelled snippets from an exported file
                  </p>
                </div>
                <RightOutlined className="text-slate-400" />
              </div>
            )}
          </div>
        </div>
      )}

      <DatasetQuickLabelsModal
        dataset={dataset}
        open={managingLabels}
        onClose={() => setManagingLabels(false)}
        onSaved={(saved) => {
          setCachedQuickLabels(Number(dataset.id), saved);
          setQuickLabels(saved);
        }}
      />

      <DatasetMetadataModal
        dataset={dataset}
        open={managingMetadata}
        onClose={() => setManagingMetadata(false)}
        // Refreshes `recordings_with_metadata` for the coverage note.
        onImported={refetchDatasets}
      />

      {canManage && (
        <ImportAnnotationsModal
          dataset={dataset}
          open={importingAnnotations}
          onClose={() => setImportingAnnotations(false)}
          // Refreshes the annotated counts shown on this page.
          onImported={() => dispatch(getAllDatasetAnnotationStats())}
        />
      )}

      {showAddRecordings && (
        <AddRecordingsModal
          dataset={dataset}
          open={addingRecordings}
          onClose={() => setAddingRecordings(false)}
          onStarted={handleIngestStarted}
        />
      )}
    </div>
  );
};
