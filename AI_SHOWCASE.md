# JetBrains IDE & AI Workflow Showcase — Cloud9 VAL Tactical Scouting

> **Cloud9 × JetBrains: Sky's The Limit 2026 — Category 1 (VALORANT / Game Changers)**
> Live Public Demo (Synthetic Mode + Local GRID Loader): https://boowenchen.github.io/cloud9-val-tactical-scouting/
> 1080p Full 857-Series Demo Video: https://youtu.be/t4jdIbXUCao

This document details how **JetBrains PyCharm 2025.3** inspections, reproducible project run configurations, and a structured AI-assisted engineering workflow were combined to build, verify, and harden **Cloud9 VAL Tactical Scouting** while maintaining strict zero-leak compliance with the licensed GRID Esports dataset.

---

## 1. JetBrains PyCharm 2025.3 Project Setup

The repository ships version-controlled JetBrains project metadata under [`.idea/`](.idea/) so any judge or contributor opening the project in **PyCharm 2025.3** (or running JetBrains CLI inspections) gets identical static-analysis rules and one-click run targets out of the box.

### Shared Inspection Profile ([`.idea/inspectionProfiles/Scouting.xml`](.idea/inspectionProfiles/Scouting.xml))

The project inspection profile **`Scouting`** enforces four high-signal Python checks across `etl/`, `scripts/`, and `tests/`:

| Inspection Class | Level | What It Protects in This Repo |
| --- | --- | --- |
| `PyArgumentListInspection` | `WARNING` | Validates worker-pool call signatures, round-state reducers, and synthetic generator helper parameters |
| `PyTypeCheckerInspection` | `WARNING` | Catches mismatched coordinate, cell-index, and `msgspec` struct/dict shapes before running the 857-series ETL |
| `PyUnusedLocalInspection` | `WARNING` | Prevents dead replay branches and stale rollback variables during ETL refactoring |
| `PyUnboundLocalVariableInspection` | `WARNING` | Guards conditional side-split and freeze-end state transitions from uninitialized bindings |

Run the exact same inspection profile headlessly with PyCharm's CLI inspector on Linux:

```sh
"$PYCHARM_HOME/bin/inspect.sh" "$PWD/scripts" "$PWD/.idea/inspectionProfiles/Scouting.xml" /tmp/scouting-inspections -v2
"$PYCHARM_HOME/bin/inspect.sh" "$PWD/etl" "$PWD/.idea/inspectionProfiles/Scouting.xml" /tmp/scouting-inspections-etl -v2
```

### Shared Run / Debug Configurations (`.idea/runConfigurations/`)

Three committed PyCharm run configurations map directly to the daily development and verification loop:

1. **[`Pytest_Suite.xml`](.idea/runConfigurations/Pytest_Suite.xml)** — Executes the full Python test suite (`tests/test_etl.py` + `tests/test_synthetic_demo.py`, `15/15` checks) inside the locked `.venv` Python 3.12 interpreter.
2. **[`Generate_Synthetic_Demo.xml`](.idea/runConfigurations/Generate_Synthetic_Demo.xml)** — Regenerates the pure-math synthetic demo bundle in `web/public/demo/` via `scripts/generate_synthetic_demo.py` with zero GRID inputs.
3. **[`Build_GRID_Aggregates_Smoke.xml`](.idea/runConfigurations/Build_GRID_Aggregates_Smoke.xml)** — Runs a fast 10-series local replay smoke test (`scripts/build_aggregates.py --limit 10` -> `derived/smoke/web-data/`) against a developer's local `GRID_DATA_DIR` without touching tracked files.

---

## 2. Structured AI-Assisted Engineering Workflow

Rather than generating monolithic code in one shot, we ran a spec-driven, test-gated workflow separating **streaming ETL**, **statistical modeling**, and **client-side spatial rendering** into independently verifiable contracts:

```mermaid
flowchart LR
    A["Licensed GRID .jsonl.zst<br/>+ Ability Supplements (Local Only)"] --> B["Streaming 3-Worker ETL<br/>etl/build_val_scouting.py<br/>(zstandard + msgspec)"]
    B --> C["Private Aggregates<br/>derived/web-data/*.json<br/>(Never Committed)"]
    D["Pure-Math Synthetic Generator<br/>scripts/generate_synthetic_demo.py"] --> E["Public Fixtures<br/>web/public/demo/*.json"]
    C -->|"Browser File API<br/>(In-Tab Memory Only)"| F["React + TypeScript + Canvas<br/>web/src/ (Vite)"]
    E -->|"GitHub Pages<br/>(Synthetic Demo Mode)"| F
    G["PyCharm 2025.3<br/>Scouting.xml + Run Configs"] -.->|"Static Inspection &amp; Tests"| B
    G -.->|"Deterministic Fixture Checks"| D
```

### Stage A — Constant-Memory 857-Series Zstd Streaming ETL (`etl/build_val_scouting.py`, `scripts/build_aggregates.py`)
- **Problem**: Processing 857 VCT & Game Changers `.jsonl.zst` series files alongside 856 ability-supplement streams without decompressing raw feeds to disk or exceeding workstation RAM.
- **Design**: Three worker processes stream compressed JSONL lines through `zstandard` + `msgspec`, joining in-feed ability supplements by `(event_id, game_id, player_id)` with linear interpolation (500 ms default tolerance; 1,200 ms for 2025 VCT Americas sparse movement feeds).
- **Integrity Guards**: Tracks `grid-started-feed` session boundaries (`session_valid=True`), applies actor/target rollback cancellations, drops reversed rounds/games, reconciles interrupted technical rounds against final game scores, and fails closed if any game's completed round total disagrees with its final score.

### Stage B — Anti-Strat & Self-Scouting Statistical Delta Engine (`etl/build_val_scouting.py`, `web/src/data.ts`, `web/src/Insights.tsx`)
- **Problem**: Raw frequency counts surface noisy 1-of-2 round flukes instead of genuine macro habits coaches can counter.
- **Design**:
  - **Team vs. League Delta**: Compares each team's 5 m cell cast rate (`distinct rounds / eligible agent rounds`) against all other teams pooled on the same map, requiring at least `10` team agent rounds, `50` comparison agent rounds, `3` cell hits, and `+5 pp` uplift.
  - **Significance Testing**: Upper-tail Fisher exact test with Bonferroni correction (`alpha = 0.05` across map cells × observed agent–ability pairs).
  - **Side-Aware & Operator Timing Layers**: Separate Attack/Defense splits (`utility_sides.json`), 3D cast-weighted aim rays (explicitly distinct from landing coordinates), Operator holder density across `[0,20)`, `[20,40)`, and `[40,∞)` s live windows, confirmed kill-displacement sightlines, and post-eco (`< 15,000` credits) vs. non-eco buy transition rates.

### Stage C — Synthetic Public Mode + Offline Local GRID Folder Loader (`scripts/generate_synthetic_demo.py`, `web/src/data.ts`, `web/vite.config.ts`)
- **Problem**: Public judges need an instant zero-setup interactive board on GitHub Pages, while authorized GRID license holders need a safe way to load their local 857-series exports with zero network egress.
- **Design**:
  - `scripts/generate_synthetic_demo.py` synthesizes deterministic, fictional team/map fixtures purely from trigonometry and integer arithmetic (verified by `tests/test_synthetic_demo.py`).
  - `web/vite.config.ts` disables automatic `public/` copying in production builds, generates fresh demo files into `web/dist/demo/`, and excludes `derived/` and `data/` from static outputs.
  - In the browser, **Load Local `derived/` Folder** reads only `index.json`, `utility_heatmaps.json`, `utility_sides.json`, and `operator_profiles.json` into tab memory—never uploading or persisting licensed data.

---

## 3. Automated Verification Matrix

Every code change is gated by four deterministic checks:

| Gate | Command | Scope |
| --- | --- | --- |
| Python Unit & Output Suite | `uv run --with pytest pytest -v` | **15/15** tests: 11 replay/rollback/grid/league/side-split unit tests (`tests/test_etl.py::TestReplay`), 2 full/smoke output checks (`tests/test_etl.py::TestOutput`), 2 synthetic demo reproducibility & cell-consistency checks (`tests/test_synthetic_demo.py`) |
| TypeScript & UI Data Suite | `cd web && npm test` | **8/8** Vitest checks (`web/src/data.test.ts`): loader routing, grid decoding, denominators, Attack/Defense splits, Operator windows, league comparisons, and local `derived/web-data/` reconciliation |
| Public Pages Build Guard | `cd web && npm run build:pages` | Strict `tsc --noEmit`, Vite bundle, fresh synthetic demo generation, and GitHub Actions [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) file-allowlist verification |
| Secret Scanning | `gitleaks detect --source . --no-banner` | **0** leaks across working tree and git history |

---

## 4. Zero GRID Data Leak Compliance

No licensed GRID `.zst`, `.jsonl`, `.csv`, `.parquet`, `.sqlite`, `.duckdb`, or private `derived/` files exist anywhere in git history or the GitHub Pages artifact.

Judges can verify zero-data compliance locally in two commands:

```sh
# 1. Confirm zero licensed raw feeds, databases, or starter-pack paths are tracked:
git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'
# Expected: 0 lines (empty output)

# 2. Confirm zero git-ignored files are tracked in the index (same check enforced in CI):
git ls-files --cached --ignored --exclude-standard -- :/
# Expected: 0 lines (empty output)
```
