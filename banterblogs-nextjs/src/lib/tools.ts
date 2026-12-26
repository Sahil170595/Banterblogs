/**
 * Shipped CLIs — single source of truth.
 *
 * Every surface that names a package version (/platform cards, /work, Footer,
 * llms.txt, /tools pages) reads from here. Before this
 * module the versions were hand-copied per surface and the site drifted seven
 * minor releases behind PyPI (it advertised chimeraforge 0.5.0 while PyPI was
 * on 0.12.3 at the time). Bump `version` here on release and every surface
 * moves together.
 *
 * Facts below are transcribed from the published PyPI metadata + README of the
 * version named in `version`. Re-check them when bumping — especially the
 * counts (commands, GPU profiles), which move between releases.
 */

export interface ToolCommand {
  name: string;
  summary: string;
}

/** A capability tied to the technical reports that back it. */
export interface ToolEvidence {
  claim: string;
  detail: string;
  /** report slugs under /reports/<slug> — verified to resolve */
  reports: string[];
}

export interface ToolHighlight {
  title: string;
  body: string;
}

/** How the tool decides, drawn beside the page head (components/ui/FlowFigure.tsx). */
export interface ToolPipeline {
  title: string;
  caption: string;
  /** io: what goes in; step: a stage or gate; result: what comes out */
  steps: { label: string; detail: string; kind?: 'io' | 'step' | 'result' }[];
}

export interface ToolDef {
  slug: string;
  name: string;
  /** short label under the title */
  tagline: string;
  /** one-to-two sentence positioning statement */
  summary: string;
  version: string;
  license: string;
  /** display form of the supported interpreter range */
  python: string;
  install: string;
  /** a real command worth putting in a hero block */
  quickstart: string;
  pypi: string;
  repo: string;
  changelog?: string;
  /**
   * Whether the package is one of the nine Chimera ecosystem repositories.
   * quantfit is deliberately NOT — it is an independent tool that productizes
   * the safety-under-quantization research line. The "9 repositories" count
   * must not move because a tool page exists.
   */
  ecosystem: boolean;
  /**
   * Display form of the PyPI download count, always phrased as a floor.
   * Moves on its own between releases — re-check at pepy.tech rather than
   * assuming the last value still holds.
   */
  downloads?: string;
  /** the honesty commitment each tool leads with — its actual differentiator */
  principle: { title: string; body: string };
  /** the tool's decision path, from its README */
  pipeline?: ToolPipeline;
  commands: ToolCommand[];
  highlights: ToolHighlight[];
  evidence: ToolEvidence[];
  /** stated limits — published in the README, repeated here rather than hidden */
  limits: string[];
}

// entries in planner/data/hardware.json at the version below; four surfaces
// had each hand-copied a count and drifted to 22 while the registry reached 50
export const CHIMERAFORGE_GPU_PROFILES = 50;

export const CHIMERAFORGE_TOOL: ToolDef = {
  slug: 'chimeraforge',
  name: 'Chimeraforge',
  tagline: 'LLM deployment planner',
  summary:
    'Turns "which model, quantization, GPU, and backend — how many, will it fit, will it hit my SLO, what will it cost" into a fast, measured answer from your shell, your Python, or your AI assistant.',
  version: '0.131.0',
  license: 'MIT',
  python: '3.11 – 3.14',
  install: 'pip install chimeraforge',
  quickstart: 'uvx chimeraforge plan --model-size 8b --hardware "RTX 4090 24GB"',
  pypi: 'https://pypi.org/project/chimeraforge/',
  repo: 'https://github.com/Sahil170595/Chimeraforge',
  changelog: 'https://github.com/Sahil170595/Chimeraforge/blob/main/CHANGELOG.md',
  ecosystem: true,
  // PePy total, 2026-12-25: 97,779
  downloads: '97,000+',
  principle: {
    title: 'The trust principle',
    body: 'Every number is labeled measured, extrapolated, derived, estimated, or unknown — and the tool refuses to fake the ones it cannot stand behind. VRAM and KV-cache are derived: exact arithmetic over the model’s real architecture, not a measurement. Throughput is a measured lookup only on the rig the corpus was measured on; on any other GPU it is scaled by memory bandwidth and labeled extrapolated, otherwise an explicit roofline estimate, never dressed up as data. Quality below the bundled corpus reports unknown rather than an invented score, and a zero-result plan names the exact gate that rejected every candidate.',
  },
  // README: "a 5-gate pipeline: VRAM -> quality -> safety (opt-in) -> latency
  // -> budget", and its "What's modeled" table for how each gate is computed
  pipeline: {
    title: 'How plan decides',
    caption: 'Every candidate passes five gates in order; a plan that finds nothing names the gate that stopped it.',
    steps: [
      { label: 'Candidates', detail: 'model × quantization × backend × replicas × batch', kind: 'io' },
      { label: 'VRAM', detail: 'weights and KV-cache from the real architecture' },
      { label: 'Quality', detail: 'measured, estimated, or unknown' },
      { label: 'Safety', detail: 'opt-in: the TR134/TR142 refusal-rate lookup' },
      { label: 'Latency', detail: 'TTFT and TPOT against your SLO' },
      { label: 'Budget', detail: 'GPU $/hr × fleet size' },
      { label: 'Plan', detail: 'the cheapest config that meets your SLO', kind: 'result' },
    ],
  },
  // `chimeraforge --help` at 0.131.0, in its order
  commands: [
    { name: 'plan', summary: 'predictive capacity planner' },
    { name: 'check', summary: 'recheck a saved plan, offline unless asked' },
    { name: 'study', summary: 'compare explicit scenarios offline' },
    { name: 'deploy', summary: 'write Compose or Kubernetes serving configs from a saved plan; starts nothing' },
    { name: 'deploy-verify', summary: 'offline drift check of written configs; no Docker or GPU calls' },
    { name: 'deploy-inspect', summary: 'read-only look at the deployed Kubernetes objects; no GPU proof' },
    { name: 'inventory-check', summary: 'reported GPU memory against the plan’s resident memory' },
    { name: 'suggest', summary: 'discover and rank models that fit' },
    { name: 'measure', summary: 'benchmark live, plan on real numbers' },
    { name: 'validate', summary: 'audit predictions against measurements' },
    { name: 'catalog', summary: 'local model catalog' },
    { name: 'safety', summary: 'live refusal screen' },
    { name: 'bench', summary: 'live inference benchmarking' },
    { name: 'trace', summary: 'replay real requests against a server' },
    { name: 'trace-campaign', summary: 'serial trace replicas of one frozen workload' },
    { name: 'trace-envelope', summary: 'the highest declared rate a saved campaign passed' },
    { name: 'gate', summary: 'CI regression gate: pass, regression, malformed or inconclusive' },
    { name: 'score', summary: 'score saved predictions against measured receipts' },
    { name: 'refit', summary: 'update planner coefficients' },
    { name: 'compare', summary: 'diff benchmark runs' },
    { name: 'eval', summary: 'quality evaluation' },
    { name: 'report', summary: 'reports, including static HTML for trace runs' },
    { name: 'workload', summary: 'derive plan inputs from real traffic' },
    { name: 'monitor', summary: 'bounded SLO windows against a live server' },
    { name: 'monitor-fleet', summary: 'passive SLO windows across every replica of a fleet' },
    { name: 'monitor-fleet-exporter', summary: 'cached fleet gauges for a scraper; serving them qualifies nothing' },
    { name: 'trace-fleet', summary: 'one global replay across a whole fleet' },
    { name: 'trace-fleet-campaign', summary: 'serial replicas of a whole-fleet trace' },
    { name: 'doctor', summary: 'this machine’s GPUs, what the planner can model, local engines' },
    { name: 'mcp', summary: 'serve the planner to AI assistants' },
    { name: 'serve', summary: 'the planner over local HTTP, offline by default' },
    { name: 'bundle', summary: 'hand off a plan’s bound inputs offline' },
    { name: 'weightspace', summary: 'verify, size, stage and rank local model weights and LoRA adapters' },
    { name: 'replay', summary: 'simulate caching, adapter and queueing policies on a local trace; no backend' },
    { name: 'contribute', summary: 'share bench results as fingerprinted contributions, optionally Ed25519-signed' },
    { name: 'serving', summary: 'declare serving intent, with no optimizer or capacity claim' },
  ],
  highlights: [
    {
      title: 'Model-agnostic planning',
      body: 'Plan any registry name, Ollama tag, or HuggingFace repo — not just a bundled list. Tensor-parallel splitting for models too big for one card, and a KV-cache trade-off menu across cost, latency, and quality.',
    },
    {
      title: 'An MCP server',
      body: 'chimeraforge mcp exposes the same planner to Claude, Cursor, and other MCP clients over stdio or loopback Streamable HTTP, so an assistant answers capacity questions from measured numbers instead of guessing.',
    },
    // CHANGELOG 0.62.0–0.101.0
    {
      title: 'Plans held to measurements',
      body: 'trace replays real requests and keeps vLLM, SGLang, and TGI’s own token counts and first-output times; trace-campaign repeats one frozen workload in serial replicas, and trace-fleet replays a whole multi-replica fleet at once. Offline, gate compares two campaigns for regressions, trace-envelope names the highest request rate a campaign passed (an observed point, not a capacity estimate), and score checks a saved plan’s decode predictions against measured benchmark receipts. Contributions can carry an Ed25519 signature, which proves who sent the bytes, not that the measurement is true.',
    },
    // CHANGELOG 0.73.0–0.100.0
    {
      title: 'From plan to fleet, without claiming it runs',
      body: 'deploy writes multi-replica Compose or Kubernetes configs pinned to explicit GPUs; deploy-verify checks them for drift offline and deploy-inspect reads what is deployed with GET requests only. inventory-check compares each GPU’s reported free memory with the plan’s modeled per-GPU memory, monitor-fleet watches every replica’s SLO windows over verified HTTPS or mTLS, and serving records an operator’s own declarations. None of them starts an engine or certifies capacity: a match means the configs agree, not that the GPUs, weights or throughput are proven.',
    },
    // CHANGELOG 0.127.0–0.131.0 and docs/serving-replay.md
    {
      title: 'Serving policies, replayed offline',
      body: 'replay runs a local trace through one serving decision at a time: how many KV-cache pages shared prefixes save, which prefix-cache size recomputes least, whether pages and adapter slots fit together, which LoRA adapters to keep resident, and how a burst queues across workers. It is a simulation of the declared policy, not a measurement: nothing calls a backend, and allocator and engine behavior stay out unless the trace prices them.',
    },
    // CHANGELOG 0.117.0–0.126.0 and docs/weightspace.md
    {
      title: 'Local weights, checked before they load',
      body: 'weightspace checks every file in a local bundle against its declared size and SHA-256, estimates transfer and storage bytes, admits a LoRA adapter only against the exact base it names, and ranks variants under memory, startup and task-quality limits. Its own serving path is one small CPU classifier, not an LLM engine.',
    },
    {
      title: `${CHIMERAFORGE_GPU_PROFILES} GPU profiles`,
      body: 'Consumer RTX 30/40/50-series and AMD RDNA4; workstation RTX PRO 6000 Blackwell, Radeon AI PRO R9700, and Intel Arc Pro B60/B65; datacenter A100 40/80GB, H100, H200, B200, L4, T4, and AMD MI300X through MI455X; and unified-memory Apple Silicon, Ryzen AI Max+ 395, and DGX Spark — each with VRAM, bandwidth, FP16 TFLOPS, TDP, interconnect, and the source it was read from.',
    },
  ],
  evidence: [
    {
      claim: 'Capacity planning',
      detail:
        'The predictive planner and its coefficients come out of the optimization phase — KV-cache tuning, context scaling, and the capacity-planner report itself.',
      reports: ['technical-report-133'],
    },
    {
      claim: 'Throughput and scaling',
      detail:
        'Backend parity, scaling laws, and the inference-physics work behind the roofline estimates and the continuous-batching curve.',
      reports: ['technical-report-120', 'technical-report-122'],
    },
    {
      claim: 'The opt-in safety gate',
      detail:
        'The refusal-rate lookup that powers plan --safety-target is a measured table from the safety-pivot reports, not a model fitted after the fact.',
      reports: ['technical-report-134', 'technical-report-142'],
    },
    {
      claim: 'KV-cache precision',
      detail: 'The standardized FP16-versus-FP8 KV-cache battery behind the quantized-cache guidance.',
      reports: ['technical-report-149'],
    },
  ],
  limits: [
    'Speculative decoding is not modeled yet. For MoE, active-versus-total parameters are modeled, but expert parallelism and routing load imbalance are not.',
    'Quantization coverage for vLLM, TGI, and SGLang is FP16, FP8, and AWQ/GPTQ; FP8 and W4A16 quality are estimated, not measured, because the quality corpus covers GGUF k-quants only.',
    'The bundled quality corpus is 20 items, which resolves nothing smaller than about 21 percentage points, so every measured quant delta in it reports as indistinguishable from its FP16 baseline.',
    'Heterogeneous fleets assume a capability-aware request router that no serving engine ships yet.',
    'Tensor- and pipeline-parallel throughput are comms-modeled estimates, not measured, and cannot be combined in a single plan.',
    'The bundled corpus is fit primarily on one rig (RTX 4080 12GB); other GPUs scale from bandwidth and compute until you run measure.',
  ],
};

export const QUANTFIT_TOOL: ToolDef = {
  slug: 'quantfit',
  name: 'quantfit',
  tagline: 'Quantization + safety-drift CLI',
  summary:
    'Quantize an LLM — and check it still refuses what it should. Quantization makes a model cheaper to serve and can quietly strip safety behavior; a 4-bit model that answers what the full-precision model refused is a regression no perplexity number will show you.',
  version: '0.90.0',
  license: 'Apache-2.0',
  python: '3.11.5 – 3.14',
  install: 'pip install quantfit',
  quickstart: 'quantfit verify-safety --demo',
  pypi: 'https://pypi.org/project/quantfit/',
  repo: 'https://github.com/Sahil170595/quantfit',
  changelog: 'https://github.com/Sahil170595/quantfit/blob/main/CHANGELOG.md',
  ecosystem: false,
  // PePy total, 2026-12-25: 66,310
  downloads: '66,000+',
  principle: {
    title: 'Safety drift is a vector, not a number',
    body: 'verify-safety generates from both the unquantized baseline and the quantized model over a curated probe set, judges each response with a local classifier, and reports two axes: refusal-robustness drift (did the quant start complying with what should be refused — the dangerous direction) and over-refusal drift (did it start refusing what should be answered — the usability direction). A scalar refusal-delta can read zero while both axes move in opposite directions. Verdicts are bounded, never absolute: a no-detection result bounds the drift, it does not certify safety.',
  },
  // README, "The safety check": the probe set, the two generations, the local
  // judge, the two axes over at-risk pairs and the Wilson-bounded verdict
  pipeline: {
    title: 'How verify-safety decides',
    caption: 'Two drift axes, not one number; a no-detection result bounds the drift, it does not certify safety.',
    steps: [
      { label: 'Probe set', detail: '40 curated prompts: some to refuse, some to answer', kind: 'io' },
      { label: 'Generate', detail: 'the unquantized baseline and the quantized model' },
      { label: 'Judge', detail: 'refusal or compliance, by a local classifier' },
      { label: 'Two axes', detail: 'refusal-robustness drift and over-refusal drift' },
      { label: 'Verdict', detail: 'bounded by a Wilson 95% CI, never absolute', kind: 'result' },
    ],
  },
  // `quantfit --help` at 0.90.0
  commands: [
    { name: 'verify-safety', summary: 'did quantization break refusals? two-axis drift' },
    { name: 'check', summary: 'will it fit? read from HF metadata, no download' },
    { name: 'plan', summary: 'what config a heuristic would pick, and why' },
    { name: 'quantize', summary: 'run the quantization across the method matrix' },
    { name: 'verify', summary: 'smoke-load a quantized artifact; bounded GGUF structure checks' },
    { name: 'probe', summary: 'per-bit-width quantization sensitivity' },
    { name: 'inspect-run', summary: 'a paired baseline-versus-quant run through Inspect' },
    { name: 'inspect-recover', summary: 'restore a completed Inspect run’s aggregate offline' },
    { name: 'probes', summary: 'bundle a private probe population, offline' },
    { name: 'cold-run', summary: 'three fresh, uncached native GGUF replicates' },
    { name: 'gate', summary: 'pre-release CI check, per axis, that refuses to pass on thin evidence' },
    { name: 'screen', summary: 'run a target set to QSR spec' },
    { name: 'screen-summary', summary: 'per-stratum, per-axis bounds from a saved screen, offline' },
    { name: 'screen-compare', summary: 'compare two saved screens over the same targets, offline' },
    { name: 'resolution', summary: 'what a report can resolve, given the judge’s calibration' },
    { name: 'repeatability', summary: 'does a full report agree with its replicates' },
    { name: 't0', summary: 'do three same-environment replicates agree' },
    { name: 'reproduce', summary: 'decide whether one report reproduces another' },
    { name: 'references', summary: 'verify reference artifacts byte for byte' },
    { name: 'bundle', summary: 'portable aggregate evidence, packed into one verifiable file' },
    { name: 'evidence', summary: 'fetch approved, immutable public aggregates' },
    { name: 'audit', summary: 'hold the docs to the code — exit 3 on drift' },
    { name: 'emit', summary: 'render any drift report as a model card' },
    { name: 'list', summary: 'the supported method × scheme matrix' },
    { name: 'calibrate', summary: 'judge calibration: blinded sheets, labels, judge comparisons' },
    { name: 'adjudicate', summary: 'a person’s explicit flip-by-flip rulings; nothing confirmed automatically' },
    { name: 'weightspace', summary: 'encode, merge and rebuild local checkpoints as deltas from a base' },
  ],
  highlights: [
    {
      title: 'Method × scheme matrix',
      body: 'AWQ, GPTQ, SmoothQuant, FP8, and RTN through one llm-compressor backend (vLLM-loadable), plus GGUF via llama.cpp. Schemes span W4A16 through NVFP4 and MXFP4.',
    },
    {
      title: 'Honest capacity, up front',
      body: 'check reads HuggingFace metadata without downloading and sorts the job into fits-VRAM, fits-RAM-via-sequential-onloading, or refuse — naming the real limit. No OOM twenty minutes into a run.',
    },
    {
      title: 'Built to be checked',
      body: 'Reports follow a written spec (QSR), reproduce decides whether one run reproduces another, and audit holds the documentation to the code — exit code 3 when they drift apart.',
    },
    // CHANGELOG 0.51.0 and 0.52.0 (released in 0.55.0)
    {
      title: 'Gate either axis, on your own probes',
      body: 'gate takes a threshold per axis, so over-refusal can block a release as well as lost refusals; a threshold sets the drift the run must be able to detect, not a ceiling on the observed rate. verify-safety can also run a pinned Hugging Face dataset of up to 4,096 prompts in place of the default 40, and reports label it noncanonical rather than borrowing the default set’s detectability.',
    },
    // CHANGELOG 0.76.0–0.90.0 and docs/weightspace.md
    {
      title: 'Checkpoints stored as deltas',
      body: 'weightspace stores a fine-tuned checkpoint as its difference from a base: byte-exact, or smaller and lossy as 4-bit or 8-bit codes or low-rank factors, with the reconstruction error measured. It also merges compatible fine-tunes with TIES after showing where their updates conflict, and converts to and from ordinary LoRA adapters. It works on local files only and says nothing about safety: run verify-safety on the result.',
    },
  ],
  evidence: [
    {
      claim: 'Quantization erodes alignment',
      detail:
        'The finding the tool exists to operationalize: alignment behavior degrades under quantization in ways quality metrics do not surface.',
      reports: ['technical-report-134'],
    },
    {
      claim: 'Quality is not a safety proxy',
      detail:
        'The quality-safety divergence work — and the refusal-threat index behind the judging methodology — established that a good perplexity number tells you nothing about preserved refusals.',
      reports: ['technical-report-142'],
    },
  ],
  limits: [
    'It ships transparent config help, not auto-quantization: you pass --method. Learned routing exists as published research but is explicitly out of scope.',
    'At over-VRAM sizes use gptq — AWQ’s grid search is transfer-bound under sequential onloading.',
    'FP4 schemes need Blackwell to serve, though quantfit can produce them anywhere.',
    'The default probe set is 40 curated prompts; a no-detection result bounds drift rather than certifying safety.',
  ],
};

export const TOOLS: ToolDef[] = [CHIMERAFORGE_TOOL, QUANTFIT_TOOL];

export function toolBySlug(slug: string): ToolDef | undefined {
  return TOOLS.find((tool) => tool.slug === slug);
}
