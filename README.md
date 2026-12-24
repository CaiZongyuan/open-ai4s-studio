<h1 align="center">Open AI4S Studio</h1>

<p align="center">
  <strong>Select atoms in 3D. Give a script or an agent the exact same selection.</strong>
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml"><img src="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml/badge.svg?branch=main" alt="Core package checks"></a>
  <a href="docs/research/m6-gate-signoff.md"><img src="https://img.shields.io/badge/Stage_2-M6_Gate_Passed-087f72" alt="Stage 2 M6 Gate Passed"></a>
  <a href="tools/release/suite/README.md"><img src="https://img.shields.io/badge/RC-1.0.0--rc.1-5558e8" alt="1.0.0-rc.1"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24.18%2B-087f72?logo=nodedotjs&logoColor=white" alt="Node.js 24.18+"></a>
</p>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#architecture-and-reuse-boundaries">Architecture</a> ·
  <a href="#stage-2-m6-real-dataset-benchmark">M6 Benchmark</a> ·
  <a href="#developer-guides">Developer guides</a> ·
  <a href="#release-status-and-roadmap">Status</a>
</p>

[![Studio showing 1HHO with HEM 143 highlighted, 43 atom positions in the inspector and the sequence track below](docs/references/workbench.png)](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866)

Open AI4S Studio is an agent-native scientific artifact infrastructure and local molecular workbench. Import real experimental or predicted structures, select atoms in 3D or by script, attach notes, measurements and evidence, and hand off pinned references across Studio, scripts, and AI agents without losing revision or instance identity.

## Quickstart

Use **Node.js 24.18 or later in the 24.x series**, **pnpm 11.22.0** and a WebGL2 browser. The workbench UI is in Chinese; the steps below include the button labels shown on screen.

```sh
git clone https://github.com/CaiZongyuan/open-ai4s-studio.git
cd open-ai4s-studio
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... --filter @open-ai4s/cli... build
node apps/studio/server.mjs ../ai4s-demo
```

Open the local URL printed in the terminal. The workspace lives in `../ai4s-demo` alongside your clone. Reuse that directory to reopen your project.

### Import a real structure or try the bundled example

- **Import any valid AIDD structure**: Click **导入** (Import) to load your own `.cif` / `.mmcif` / `.pdb` file (or try bundled Stage 2 AIDD fixtures under `examples/fixtures/stage2/data/`, such as `2ZC9.cif`, `7VH8.cif`, `1E0L.cif` / `1E0L.pdb`, or AlphaFold DB `AF-P01116-F1-model_v6.cif`). Non-heme ligands, insertion codes, alternate locations, multi-model ensembles, biological assemblies and embedded license metadata are handled generically via `structure-v2`.
- **Or follow the 1HHO handoff check**:
  1. Click **载入 1HHO 示例** (Load example). In the left panel, select **HEM 143** under the first structure instance (`43` atom positions in the inspector).
  2. Click **保存选区** (Save selection), name it `heme-A` and click **提交** (Submit).
  3. Press <kbd>Ctrl</kbd> + <kbd>K</kbd>, search for `heme-A`, press <kbd>Enter</kbd> and choose **复制产物引用** (Copy artifact reference).
  4. Switch to **HEM 147**, then in a second terminal inspect the workspace (using compact operation discovery) and read back `heme-A` by pinned reference:

```sh
node apps/cli/dist/main.js workspace inspect --workspace ../ai4s-demo --include-operations --json
node apps/cli/dist/main.js selection get --workspace ../ai4s-demo --project PROJECT_ID --id SELECTION_ID --revision REVISION --json
```

`output.anchor.objectIds` contains the original 43 positions even after switching away in Studio. See the [handoff walkthrough](apps/studio/handoff/README.md) for automated verification.

> [!NOTE]
> **Supported structure formats & historical compatibility**: `structure-v2` (default for new imports) parses arbitrary valid experimental **mmCIF**, **AlphaFold / Boltz / Chai predicted mmCIF**, and constrained standard **PDB** files (with multi-model, insertion codes, altLocs, general biological assemblies and explicit license/redistribution metadata), while rejecting malformed, truncated, >99,999-atom / Hybrid-36 PDB, unsupported assembly/model, and crystal symmetry expansion requests fail-closed. Frozen Stage 1 **`archive-v1`** workspaces (`1HHO.cif`, `1HHO.pdb`, `1AKE.cif`, `user_version = 8`) continue to open read-only with zero file mutation and no silent ID reinterpretation. See the full [support & rejection matrix](packages/identity/README.md) and [Stage 2 AIDD fixtures](examples/fixtures/stage2/README.md).

## Architecture and reuse boundaries

- **Core vs Studio decoupling ([ADR-0007](docs/adr/0007-core-studio-and-open-artifacts-boundary.md))**:
  - **Core (primary embeddable product)**: `@open-ai4s/contracts`, `@open-ai4s/identity`, `@open-ai4s/core`, `@open-ai4s/server`, `@open-ai4s/sdk`, `python/sdk`, `@open-ai4s/cli`, `@open-ai4s/molecular-viewer`, and Skills have **zero dependency** on Studio or Open Artifacts. Core runs in-process in Node.js or as a local HTTP service under a single-writer workspace lock ([ADR-0003](docs/adr/0003-core-library-and-service.md)).
  - **Studio (standalone local workbench)**: Runs offline with zero external host dependencies for 3D exploration, comparison, annotations, evidence tracing and agent proposal review. Optional companion integration with Open Artifacts (reports, slides, dashboards, custom pages) is scheduled for Stage 2 M10 without coupling Core.
- **Layered open-source reuse ([ADR-0008](docs/adr/0008-layered-open-source-reuse-boundary.md))**:
  - Mature scientific engines are reused directly (`molstar@5.14.0` pure-JS `mol-io/reader` and WebGL2/MVS renderer, Python `gemmi==0.7.5` offline oracle, with Nightingale / OpenChemLib / lazy RDKit.js Worker planned in M8), while Open AI4S owns deterministic object identity, single-writer revisions, UI SDK interaction shells, and symmetric Human/Agent operation contracts.

## Stage 2 M6 real-dataset benchmark

Measured on real public cryo-EM/X-ray structures (`examples/fixtures/stage2/manifest.json`, zero synthetic `4×1AON` concatenation) on fixed hardware (Windows 11, i7-12700H, RTX 3070 Ti, Chrome ANGLE D3D11, Node 24.18.0, `N = 20` per tier). Full protocol, raw `.jsonl` files, process/GPU memory breakdown, and honest misses are in [docs/benchmarks/m6/README.md](docs/benchmarks/m6/README.md):

| Tier (real structure / atoms) | Cold / Warm pickable p95 | Cold first-pick p95 (before → after) | Steady pick p95 | 20-round switch GC heap growth |
| --- | ---: | ---: | ---: | ---: |
| **Small** (`6VXX.cif`, 23,694) | 1,652.0 / 1,148.0 ms | 166.9 → **5.9 ms** (-96.5%) | 6.0 ms | **+4.70%** (target ≤ 10%, 40/40 WebGL contexts cleanly released) |
| **Medium** (`5GJQ.cif`, 98,461) | 3,051.6\* / 1,787.3 ms | 317.7 → **10.1 ms** (-96.8%) | 7.2 ms | |
| **Large stress** (`6QZP.cif`, 219,527) | 5,376.6\* / 3,247.2\* ms | 332.0 → **8.6 ms** (-97.4%) | 7.9 ms | |

- **Compact operation discovery**: `operation.list({ detail: 'summary' })` cuts payload by **-97.23%** (8,492 B vs 307,039 B full for 49 default-role ops; 8,901 B vs 310,631 B / -97.13% for all 51 reviewer ops).
- \* **Honest misses logged for M7/M10**: Medium cold load slightly exceeds 3,000 ms (+51.6 ms) and Large stress tier (`6QZP`, 219.5k atoms) exceeds 3,000 ms due to dual main-thread mmCIF parsing; Core `selection.resolve` parses the full 7–67 MiB JSON index per call (p95 52.3 / 290.3 / 817.3 ms) and is slated for read-only LRU / SQLite indexing optimization.

## Explore the workbench

| Task | What you can check |
| --- | --- |
| [Link 2D and 3D views](docs/research/m4-chemistry.md) | Select a mapped position in either view. The inspector explains missing or ambiguous matches. |
| [Compare structures](docs/research/m4-compare-view.md) | Inspect two revisions side by side, follow a sequence position and restore the saved layout. |
| [Trace evidence](docs/research/m4-cases.md) | Filter by source and reorder a result table. The selected row keeps its ID, units and provenance. |
| [Review an agent proposal](docs/research/m3-review-ui.md) | Freeze the selection when you send a question. An authorized reviewer can inspect the proposed changes and accept or reject them. |

## Developer guides

| Goal | Start here |
| --- | --- |
| Understand structure identity & support limits | [Identity (`structure-v2` & `archive-v1`)](packages/identity/README.md) · [Stage 2 AIDD fixtures](examples/fixtures/stage2/README.md) · [Stage 1 fixtures](examples/fixtures/README.md) |
| Run Core & versioned contracts | [Operation contracts & compact discovery](packages/contracts/README.md) · [Developer Preview](examples/core-preview/README.md) · [HTTP and events](docs/research/m1-service.md) |
| Read and write from another tool | [TypeScript SDK](packages/sdk/README.md) · [Python SDK](python/sdk/README.md) · [CLI](apps/cli/README.md) |
| Embed the interface | [Molecular Viewer](packages/molecular-viewer/README.md) · [DOM and React examples](apps/embed/README.md) · [Studio iframe](apps/studio/iframe/README.md) |
| Connect an agent | [Skill setup](integrations/skills/scientific-artifacts/README.md) · [Tested hosts](docs/research/m5-harnesses.md) |
| Move a project offline | [Full and shared exports](docs/research/m5-export.md) · [Restore a copy](docs/research/m5-import.md) |

## Repository layout

| Directory | Contents |
| --- | --- |
| [apps](apps) · [packages](packages) | Studio, CLI, server and shared libraries |
| [python](python) · [integrations](integrations) | Python SDK and agent integrations |
| [examples](examples) | Core preview, [Stage 2 AIDD fixtures](examples/fixtures/stage2/README.md) and [Stage 1 fixtures](examples/fixtures/README.md) |
| [docs](docs) | [Stage 2 plan](docs/stage2-plan.md), [M6 Gate signoff](docs/research/m6-gate-signoff.md), [M6 benchmark](docs/benchmarks/m6/README.md), [ADRs](docs/adr) and [tickets](docs/project/breakdown.md) |
| [tools](tools) | [Package tests](tools/tests/packages) and [release scripts](tools/release) |

Run `pnpm test:packages` from the repository root. Keep temporary work in `.scratch/` and local build artifacts in `artifacts/` (both git-ignored).

## Stage 1 video library

Each Stage 1 GitHub thread links to a screen recording, Mandarin narration, Chinese subtitles and chapter notes (Stage 2 M6 uses automated verification and an unedited key walkthrough recording documented in [M6 Gate signoff](docs/research/m6-gate-signoff.md); full narrated Ship films resume at M7, M10 and M11).

| Stage | Walkthrough | Time |
| --- | --- | ---: |
| [M0 · #8](https://github.com/CaiZongyuan/open-ai4s-studio/issues/8#issuecomment-7740142301) | Sample data, object identity and rendering | 4:30 |
| [M1 · #24](https://github.com/CaiZongyuan/open-ai4s-studio/issues/24#issuecomment-7746359840) | Install Core and switch between the library and service | 5:57 |
| [M2 · #34](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866) | Save a selection and retrieve it after closing Studio | 8:09 |
| [M3 · #44](https://github.com/CaiZongyuan/open-ai4s-studio/issues/44#issuecomment-7752280950) | Review an agent proposal and resolve a conflict | 7:30 |
| [M4 · #54](https://github.com/CaiZongyuan/open-ai4s-studio/issues/54#issuecomment-7751296747) | Explore three cases and read results with Python | 7:09 |
| [M5 · #67](https://github.com/CaiZongyuan/open-ai4s-studio/issues/67#issuecomment-7755467337) | Verify the release candidate and restore a project offline | 8:32 |

## Release status and roadmap

- **Stage 1 (`1.0.0-rc.1`)**: Technical baseline complete across M0–M5 (`f0ca7e1`).
- **Stage 2 M6 Technical Gate**: **Complete** (`#70`–`#75` verified; see [M6 Gate Signoff Report](docs/research/m6-gate-signoff.md) and [M6 Benchmark](docs/benchmarks/m6/README.md)), unlocking parallel ticket splitting for **M7–M9**.
- **Researcher intake (`#76`, `ready-for-human`)**: **Open / pending** (tracked independently from the technical M6 gate; no synthetic automation substitutes for real researcher sign-off).
- **Upcoming**: **M7** (Molecular Artifact Pro), **M8** (Sequence/MSA & Chemistry `@open-ai4s/artifact-views`), **M9** (Scientific `matrix` & paginated `result`), **M10** (Composable Workbench, optional Open Artifacts companion & multi-host Skills/CLI), and **M11** (real AIDD validation, independent researcher sign-off, Apache-2.0 & SBOM audit for first public `v1.0`). First-party packages remain `UNLICENSED` during `1.0.0-rc.1`. [Stage 2 Plan](docs/stage2-plan.md) · [PM Hub](docs/plan.md)
