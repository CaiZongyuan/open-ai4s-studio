<h1 align="center">Open AI4S Studio</h1>

<p align="center">
  <strong>Select atoms in 3D. Give a script or an agent the exact same selection.</strong>
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml"><img src="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml/badge.svg?branch=main" alt="Core package checks"></a>
  <a href="tools/release/suite/README.md"><img src="https://img.shields.io/badge/RC-1.0.0--rc.1-5558e8" alt="1.0.0-rc.1"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24.18%2B-087f72?logo=nodedotjs&logoColor=white" alt="Node.js 24.18+"></a>
</p>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866">▶ Watch the demo</a> ·
  <a href="#developer-guides">Developer guides</a> ·
  <a href="#video-library">Video library</a>
</p>

[![Studio showing 1HHO with HEM 143 highlighted, 43 atom positions in the inspector and the sequence track below](docs/references/workbench.png)](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866)

Open AI4S Studio is a local workbench for exploring molecular structures and reviewing scientific results. Save a selection, attach a note or a distance measurement, and reopen the scene with its original data and camera view.

**What survives a handoff?** In the bundled 1HHO example, HEM 143 and HEM 147 each contain 43 atom positions. They share none of them. A saved selection pins the structure revision, assembly instance and object IDs, so the recipient can recover HEM 143 even after you switch to HEM 147.

## Quickstart

Use **Node.js 24.18 or later in the 24.x series**, **pnpm 11.22.0** and a WebGL2 browser. The workbench UI is in Chinese. The steps below include the button labels you’ll see on screen.

```sh
git clone https://github.com/CaiZongyuan/open-ai4s-studio.git
cd open-ai4s-studio
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... --filter @open-ai4s/cli... build
node apps/studio/server.mjs ../ai4s-demo
```

Open the local URL printed in the terminal. The workspace lives in `../ai4s-demo` alongside your clone. Reuse that directory to reopen your project.

### Save a selection and find it again

1. Click **载入 1HHO 示例** (Load example). In the left panel, select **HEM 143** under the first structure instance. Look for **43** atom positions in the inspector.
2. Click **保存选区** (Save selection), name it `heme-A` and click **提交** (Submit).
3. Press <kbd>Ctrl</kbd> + <kbd>K</kbd>, search for `heme-A` and press <kbd>Enter</kbd>. Choose **复制产物引用** (Copy artifact reference).
4. Press <kbd>Esc</kbd> and switch to **HEM 147**. In a second terminal, return to the repository root and read the saved selection using the reference you copied.

Check that `output.workspaceId` from the first command matches the copied `workspaceId`. In the second command, replace `PROJECT_ID`, `SELECTION_ID` and `REVISION` with `projectId`, `ref.id` and `ref.revision` respectively.

```sh
node apps/cli/dist/main.js workspace inspect --workspace ../ai4s-demo --json
node apps/cli/dist/main.js selection get --workspace ../ai4s-demo --project PROJECT_ID --id SELECTION_ID --revision REVISION --json
```

`output.anchor.objectIds` contains the original 43 positions. To see how the test checks each ID, follow the [handoff walkthrough](apps/studio/handoff/README.md).

> [!NOTE]
> The current `archive-v1` reader verifies the exact bytes of three bundled files — `1HHO.cif`, `1HHO.pdb` and `1AKE.cif`. See the [supported inputs](packages/identity/README.md) and [data sources and licenses](examples/fixtures/README.md).

## Explore the workbench

| Task | What you can check |
| --- | --- |
| [Link 2D and 3D views](docs/research/m4-chemistry.md) | Select a mapped position in either view. The inspector explains missing or ambiguous matches. |
| [Compare structures](docs/research/m4-compare-view.md) | Inspect two revisions side by side, follow a sequence position and restore the saved layout. |
| [Trace evidence](docs/research/m4-cases.md) | Filter by source and reorder a result table. The selected row keeps its ID, units and provenance. |
| [Review an agent proposal](docs/research/m3-review-ui.md) | Freeze the selection when you send a question. An authorized reviewer can inspect the proposed changes and accept or reject them. |

## Developer guides

Core runs inside Node.js or as a local HTTP service. Both use the same operation definitions and revision history. A workspace has one writer at a time. [How the two entry points share a workspace](docs/adr/0003-core-library-and-service.md)

| Goal | Start here |
| --- | --- |
| Run Core in your application | [Developer Preview](examples/core-preview/README.md) · [HTTP and events](docs/research/m1-service.md) · [Operation schemas](packages/contracts/README.md) |
| Read and write from another tool | [TypeScript SDK](packages/sdk/README.md) · [Python SDK](python/sdk/README.md) · [CLI](apps/cli/README.md) |
| Embed the interface | [Molecular Viewer](packages/molecular-viewer/README.md) · [DOM and React examples](apps/embed/README.md) · [Studio iframe](apps/studio/iframe/README.md) |
| Connect an agent | [Skill setup](integrations/skills/scientific-artifacts/README.md) · [Tested hosts](docs/research/m5-harnesses.md) |
| Move a project offline | [Full and shared exports](docs/research/m5-export.md) · [Restore a copy](docs/research/m5-import.md) |

## Repository layout

| Directory | Contents |
| --- | --- |
| [apps](apps) · [packages](packages) | Studio, CLI, server and shared libraries |
| [python](python) · [integrations](integrations) | Python SDK and agent integrations |
| [examples](examples) | Core preview and [verified sample files](examples/fixtures/README.md) |
| [docs](docs) | [Project tickets](docs/project/breakdown.md), architecture and [benchmark results](docs/benchmarks/m5/README.md) |
| [tools](tools) | [Package tests](tools/tests/packages) and [release scripts](tools/release) |

Run `pnpm test:packages` from the repository root. Keep temporary work in `.scratch/` and local build artifacts in `artifacts/`. Git ignores both directories.

## Video library

Each GitHub thread links to a screen recording, Mandarin narration, Chinese subtitles and chapter notes.

| Stage | Walkthrough | Time |
| --- | --- | ---: |
| [M0 · #8](https://github.com/CaiZongyuan/open-ai4s-studio/issues/8#issuecomment-7740142301) | Sample data, object identity and rendering | 4:30 |
| [M1 · #24](https://github.com/CaiZongyuan/open-ai4s-studio/issues/24#issuecomment-7746359840) | Install Core and switch between the library and service | 5:57 |
| [M2 · #34](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866) | Save a selection and retrieve it after closing Studio | 8:09 |
| [M3 · #44](https://github.com/CaiZongyuan/open-ai4s-studio/issues/44#issuecomment-7752280950) | Review an agent proposal and resolve a conflict | 7:30 |
| [M4 · #54](https://github.com/CaiZongyuan/open-ai4s-studio/issues/54#issuecomment-7751296747) | Explore three cases and read results with Python | 7:09 |
| [M5 · #67](https://github.com/CaiZongyuan/open-ai4s-studio/issues/67#issuecomment-7755467337) | Verify the release candidate and restore a project offline | 8:32 |

## Release status

**1.0.0-rc.1** is a local release candidate. All six automated verification paths passed. Researcher sign-off and public distribution rights are pending. First-party packages are marked `UNLICENSED`. [Release verification](tools/release/suite/README.md) · [Performance measurements](docs/benchmarks/m5/README.md) · [Roadmap](docs/plan.md)
