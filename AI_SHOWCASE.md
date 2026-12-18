# JetBrains IDE & AI Workflow Showcase — Cloud9 VAL Tactical Scouting

> **Cloud9 × JetBrains: Sky's The Limit 2026 — Category 1 (VALORANT / Game Changers)**
> **Live Real 857-Series Aggregate Demo (Cloudflare Pages, Zero Raw GRID Files)**: https://cloud9-val-scouting.pages.dev/
> **Public Synthetic Demo (GitHub Pages + Local GRID Folder Loader)**: https://boowenchen.github.io/cloud9-val-tactical-scouting/
> **1080p Full 857-Series Demo Video**: https://youtu.be/t4jdIbXUCao

This document details how **JetBrains PyCharm 2025.3** (`.idea/inspectionProfiles/Scouting.xml`, `.idea/runConfigurations/`), repository-scoped **JetBrains Junie guidelines** (`.junie/guidelines.md`), and a deterministic, test-gated AI engineering workflow work together to build, review, and verify **Cloud9 VAL Tactical Scouting**—including our original **Pre-Match Veto & Vulnerability Matrix**, **Role/Agent Filtering**, and **Operator Transfer Telemetry**—with zero licensed GRID data leaks.

---

## 1. JetBrains Project Architecture (`.idea/` + `.junie/`)

Every JetBrains configuration file committed to this repository serves a concrete, verifiable engineering control rather than boilerplate:

### 1.1 Repository Guidelines for JetBrains Junie / Air ([`.junie/guidelines.md`](.junie/guidelines.md))

[`.junie/guidelines.md`](.junie/guidelines.md) codifies the four non-negotiable engineering contracts that any IDE-resident AI coding agent (Junie / JetBrains Air) or human contributor must obey on every PR:

1. **Zero GRID Data Leak Guardrail**: Hard-forbids staging or committing `.zst`, `.jsonl`, `.csv`, `.parquet`, `.sqlite*`, `.duckdb*`, `derived/`, or `web/public/data/`, and documents the strict separation between GitHub Pages (`npm run build:pages`, pure-math synthetic fixtures) and Cloudflare Pages (out-of-band static aggregate deployment of precomputed JSONs).
2. **Schema v1 & Fisher Exact Test Contract**: Preserves `schema: 1` across `index.json`, `operator_profiles.json`, `utility_heatmaps.json`, and `utility_sides.json`; enforces distinct round denominators (never summing cell rounds); requires Bonferroni-adjusted upper-tail Fisher exact testing (`alpha = 0.05`) across `map.columns * map.rows * observedAgentAbilityPairs`; and requires 100% deterministic Pick/Ban scoring with zero ungrounded LLM text.
3. **Broadcast UI Design Tokens**: Locks typography (`Barlow Condensed` 700 + `Inter` `tabular-nums`), Cloud9 palette (`--cyan: #00aeef`, `--ink: #0b111a`, `--panel: #111b28`), semantic Pick/Ban/Transfer colors, and `@media print` brief compatibility.
4. **Mandatory Verification Commands**: Lists the exact `pytest`, PyCharm `inspect.sh`, Vitest, `npm run build:pages`, and `git ls-files` / `gitleaks` gates required before pushing.

### 1.2 Shared PyCharm Inspection Profile ([`.idea/inspectionProfiles/Scouting.xml`](.idea/inspectionProfiles/Scouting.xml))

The shared inspection profile **`Scouting`** enforces four high-signal Python checks across `etl/`, `scripts/`, and `tests/`:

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

### 1.3 Shared PyCharm Run Configurations (`.idea/runConfigurations/`)

Four version-controlled run configurations map directly to the full Python + TypeScript verification loop inside PyCharm:

1. **[`Pytest_Suite.xml`](.idea/runConfigurations/Pytest_Suite.xml)** — Runs `.venv/bin/python -m pytest -v` (`tests/test_etl.py` + `tests/test_synthetic_demo.py`, `15/15` tests).
2. **[`Vitest_Suite.xml`](.idea/runConfigurations/Vitest_Suite.xml)** — Runs `cd web && npm test && npm run build:pages`, validating Fisher exact tests, side-split math, the Pre-Match Veto Matrix, Operator transfer telemetry, and strict synthetic-only public bundling (`14/14` Vitest checks).
3. **[`Generate_Synthetic_Demo.xml`](.idea/runConfigurations/Generate_Synthetic_Demo.xml)** — Regenerates `web/public/demo/` purely from trigonometry and integer arithmetic with zero GRID inputs.
4. **[`Build_GRID_Aggregates_Smoke.xml`](.idea/runConfigurations/Build_GRID_Aggregates_Smoke.xml)** — Runs a fast 10-series replay smoke test (`scripts/build_aggregates.py --limit 10` -> `derived/smoke/web-data/`) against a local `GRID_DATA_DIR`.

---

## 2. Concrete PR Workflow Walkthrough — Pre-Match Veto Matrix & Operator Transfer Telemetry

To go beyond the Category 1 blueprint (per official Update `#47940`, *"Think Like a Coach"*), we shipped an end-to-end feature upgrade governed directly by `.junie/guidelines.md` and the PyCharm verification loop:

```mermaid
flowchart LR
    G[".junie/guidelines.md<br/>+ .idea/Scouting.xml"] -->|"Schema v1 & Zero-Leak Constraints"| S1["1. Pure Analytics Engine<br/>web/src/veto.ts"]
    S1 -->|"Deterministic Veto Score<br/>+ Phase Shift & Pickup Telemetry"| S2["2. Broadcast UI Components<br/>web/src/VetoMatrix.tsx<br/>web/src/main.tsx + Insights.tsx"]
    S2 -->|"Real 857-Series + Synthetic Tests"| S3["3. Automated Verification<br/>web/src/veto.test.ts<br/>Pytest (15/15) + Vitest (14/14)"]
    S3 -->|"Zero-Leak Audit (0 lines)"| S4["4. Dual-Tier Publish<br/>GitHub Pages (Synthetic)<br/>CF Pages (Real 857-Series Aggregates)"]
```

### Step 1 — Schema-Safe Analytical Derivation (`web/src/veto.ts`)
- **Constraint from `.junie/guidelines.md`**: Derive all new coaching signals from existing `schema: 1` aggregate exports without re-running the 160 GB raw ETL or breaking backward compatibility.
- **Implementation**:
  - **`buildVetoMatrix(data, homeId, opponentId)`**: Evaluates every map in the loaded dataset (all **13 maps** on real 857-series data; **2 maps** on synthetic demo) across four deterministic terms: Bonferroni-significant habit delta (`oppSigCount - homeSigCount`), recorded round depth (`homeRounds` vs. `oppRounds`), 0–20s opening and post-eco Operator pressure differentials, and top exploitable habit delta. Emits an explicit **`PICK` / `BAN` / `CONTESTED` / `LOW SAMPLE`** verdict and exact numeric rationale.
  - **`operatorTelemetry(profile, geo, sources)`**: Surfaces **mid-round Operator pickup/transfer rounds** (`operator_rounds - opening`, detected in `227/1,094` real team-map profiles), **dual-Op freeze buys** (`new_units - buys`, detected in `28` profiles), **carry retention**, **phase anchor shifts** across `0–20s → 20–40s → 40s+`, and the team's observed map sniper-role agent pool.
  - **`rosterAgents(sources)` & `agentRole(agent)`**: Maps all 29 VALORANT agents (including `Tejo`, `Vyse`, `Waylay`, `Clove`, `Veto`, `Miks`) into `Duelist / Initiator / Controller / Sentinel` for synchronized heatmap and `Team vs League` filtering.

### Step 2 — Broadcast-Grade UI Integration (`web/src/VetoMatrix.tsx`, `web/src/main.tsx`, `web/src/Insights.tsx`)
- Added **Veto Matrix** as a first-class mode alongside **Anti-Strat** and **Self-Scouting** (and embedded directly below the Anti-Strat Brief for one-scroll review). Clicking any map row opens that map's full spatial radar and brief immediately.
- Added **Role + Agent (with round counts)** filtering to the Utility Heatmap toolbar, synchronized with `Team vs League` cards via a clearable filter banner.
- Added the **Operator Holder & Phase Transfer Telemetry Strip** directly beneath the `0–20s / 20–40s / 40s+` window selector.

### Step 3 — Deterministic Testing & Real-Data Reconciliation (`web/src/veto.test.ts`)
- Added unit tests verifying role mapping, roster aggregation, synthetic mid-round pickup / dual-Op / phase-shift detection, unplayed-map Ban/Pick asymmetry, AND a real-data integration test reconciling **Cloud9 vs. Sentinels across all 13 VCT maps** (confirming `Haven` & `Pearl` as **PICK**, `Sunset` / `Corrode` / `Split` as **BAN**, `Breeze` / `Summit` as **LOW SAMPLE**, and non-zero mid-round Operator pickups on Sentinels Lotus).

### Step 4 — Zero-Leak Compliance Gate & Dual-Tier Deployment
- Verified `git ls-files` and `git ls-files --cached --ignored --exclude-standard -- :/` return **0 lines** before pushing to `boowenchen/cloud9-val-tactical-scouting`.
- GitHub Actions (`.github/workflows/deploy-pages.yml`) automatically runs `npm ci && npm test && npm run build:pages` and enforces its strict file allowlist to publish the synthetic demo to GitHub Pages.
- Independently deployed the static real-aggregate build (zero raw GRID events, zero `.zst`/`.jsonl` files) to `https://cloud9-val-scouting.pages.dev/` so judges can inspect real Cloud9, Cloud9 GC, and Sentinels tactics in one click.

---

## 3. Core Data & Statistical Architecture

```mermaid
flowchart LR
    A["Licensed GRID .jsonl.zst<br/>+ Ability Supplements (Local Only)"] --> B["Streaming 3-Worker ETL<br/>etl/build_val_scouting.py<br/>(zstandard + msgspec)"]
    B --> C["Private Aggregates<br/>derived/web-data/*.json<br/>(Never Committed)"]
    D["Pure-Math Synthetic Generator<br/>scripts/generate_synthetic_demo.py"] --> E["Public Fixtures<br/>web/public/demo/*.json"]
    C -->|"Browser File API or<br/>Out-of-Band Static CF Pages"| F["React + TypeScript + Canvas<br/>web/src/ (Vite)"]
    E -->|"GitHub Pages<br/>(Synthetic Demo Mode)"| F
    G["PyCharm 2025.3 + .junie/<br/>Scouting.xml + Run Configs"] -.->|"Inspections, Guidelines & Tests"| B
    G -.->|"Deterministic Fixture & Veto Checks"| F
```

- **Constant-Memory 857-Series Zstd Streaming ETL** (`etl/build_val_scouting.py`): 3 worker processes stream compressed JSONL through `zstandard` + `msgspec`, joining 856 ability-supplement streams with linear interpolation (500 ms default; 1,200 ms for 2025 VCT Americas sparse movement feeds), enforcing `session_valid=True`, actor/target rollbacks, and fail-closed score reconciliation.
- **Anti-Strat, Self-Scouting & Veto Delta Engine** (`web/src/data.ts`, `web/src/veto.ts`): Compares 5 m cell cast rates against league peers (`>=10` team rounds, `>=50` peer rounds, `>=3` hits, `>=+5 pp`), applies Bonferroni-corrected upper-tail Fisher exact testing (`alpha = 0.05`), and aggregates map-wide utility + Operator pressure into pre-match Pick/Ban calls.

---

## 4. Automated Verification Matrix

Every change is gated by five deterministic checks:

| Gate | Command | Scope |
| --- | --- | --- |
| Python Unit & Output Suite | `.venv/bin/pytest -v` | **15/15** tests: 11 replay/rollback/grid/league/side-split unit tests, 2 full/smoke output checks, 2 synthetic demo reproducibility checks |
| TypeScript, Data & Veto Suite | `cd web && npm test` | **14/14** Vitest checks (`data.test.ts` + `veto.test.ts`): loader routing, side splits, Fisher exact test, Operator transfer telemetry, Role/Agent aggregation, synthetic + 13-map real Cloud9 vs. Sentinels Veto Matrix |
| Public Pages Build Guard | `cd web && npm run build:pages` | Strict `tsc --noEmit`, Vite bundle, fresh synthetic demo generation, and `.github/workflows/deploy-pages.yml` file-allowlist verification |
| Zero GRID Data Leak Check | `git ls-files --cached --ignored --exclude-standard -- :/` | **0** ignored/licensed files tracked in Git index or history |
| Secret Scanning | `gitleaks detect --source . --no-banner` | **0** credential leaks across working tree and commit history |
