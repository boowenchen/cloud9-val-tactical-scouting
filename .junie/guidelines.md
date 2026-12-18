# Junie & JetBrains AI Guidelines — Cloud9 VAL Tactical Scouting

These repository guidelines govern all automated and IDE-assisted edits in `cloud9-val-tactical-scouting` (PyCharm 2025.3, WebStorm, JetBrains Junie / Air).

---

## 1. Zero GRID Data Leak Policy (Hard Invariant)

- **NEVER stage, commit, or bundle** any licensed GRID raw feeds, supplements, metadata, or private `derived/` exports into Git or the GitHub Pages artifact.
  - Forbidden patterns in `git ls-files`: `*.zst`, `*.jsonl`, `*.csv`, `*.parquet`, `*.sqlite*`, `*.duckdb*`, `derived/`, `web/public/data/`, `stl-hackathon-2026-grid-starter/`.
- **Two-tier hosting boundary**:
  - **Public GitHub Repo & GitHub Pages (`npm run build:pages`)**: Strictly code + pure-math synthetic demo fixtures (`web/public/demo/*.json`, generated solely by `scripts/generate_synthetic_demo.py`). Verified by `.github/workflows/deploy-pages.yml` allowlist check.
  - **Cloudflare Pages Static Aggregate Demo (`cloud9-val-scouting.pages.dev`)**: Deployed out-of-band from local precomputed aggregate JSON (`index.json`, `operator_profiles.json`, `utility_heatmaps.json`, `utility_sides.json` — zero raw GRID events) outside the Git index, per Cloud9/GRID hackathon rulings (`#45930`, `#46045`, `#46092`).
- Always run the zero-leak check before committing:
  ```sh
  git ls-files --cached --ignored --exclude-standard -- :/
  git ls-files | grep -Ei '\.(zst|jsonl|csv|parquet|sqlite|duckdb)$|^derived/|stl-hackathon-2026-grid-starter'
  ```
  Both commands must return **0 lines**.

---

## 2. ETL & Statistical Contracts (`etl/`, `web/src/data.ts`, `web/src/veto.ts`)

- **Schema v1 compatibility**: Never break `schema: 1` contracts across `index.json`, `operator_profiles.json`, `utility_heatmaps.json`, and `utility_sides.json`. New analytics (e.g., Pre-Match Veto & Vulnerability Matrix, Operator mid-round pickup/transfer and phase anchor shift telemetry, Role/Agent filters) must derive cleanly from existing aggregate fields (`opening`, `carried`, `buys`, `new_units`, `windows`, `anomalies`, `grids`, `utility_sides`).
- **Distinct round denominators**: Multiple casts in one round may occupy multiple 5 m cells. Never sum cell round counts to compute total rounds.
- **Fisher exact significance contract**:
  - `deviations()` in `web/src/data.ts` computes the upper-tail Fisher exact test (`fisher(hits, total, others, pool)`) with Bonferroni adjustment across `map.columns * map.rows * observedAgentAbilityPairs` at `alpha = 0.05`.
  - Any recommendation or `Pick / Ban / Contested` classification in `web/src/veto.ts` must be 100% deterministic, reproducible, and backed by exact round counts, percentage-point deltas, and `p`-values. Never add ungrounded LLM prose or chatboxes.
- **Side-split and replay integrity**: Keep `etl/build_val_scouting.py` fail-closed on score vs. completed-round mismatches and preserve rollback/session-boundary handling tested in `tests/test_etl.py`.

---

## 3. UI Design Tokens & Broadcast Standards (`web/src/`)

- Follow the established Cloud9 Tactical Scouting visual system in `web/src/style.css`:
  - Typography: `'Barlow Condensed'` (`700`, uppercase) for headings/deltas/tags; `'Inter'` (`tabular-nums`) for telemetry and tables.
  - Palette: `--cyan: #00aeef`, `--ink: #0b111a`, `--panel: #111b28`, `--raised: #172331`, `--line: #263546`, `--sub: #9baec3`.
  - Semantic tags: Pick `#4fe3b8` / `#0d362d`, Ban `#ff8086` / `#3a1720`, Contested `#ffd675` / `#352a12`, Transfer alert `#ffbe78` / `#2f1f14`.
- Maintain full `@media print` support so **Export brief** produces clean light-mode coaching PDFs for the tactical board, brief cards, and Veto Matrix.
- Avoid unnecessary external runtime requests; map banners, minimaps, and agent portraits resolve from bundled Vite assets (`web/src/artwork.ts`).

---

## 4. Mandatory Verification Commands (PyCharm & CLI)

Before opening a PR or pushing to `main`, run all four gates and confirm 100% green:

1. **Python ETL & Synthetic Demo Tests** (or PyCharm Run Config `Pytest Suite (ETL + Synthetic Demo)`):
   ```sh
   .venv/bin/pytest -v
   ```
2. **PyCharm Static Inspection Profile** (`.idea/inspectionProfiles/Scouting.xml`):
   ```sh
   "$PYCHARM_HOME/bin/inspect.sh" "$PWD/etl" "$PWD/.idea/inspectionProfiles/Scouting.xml" /tmp/scouting-inspections-etl -v2
   "$PYCHARM_HOME/bin/inspect.sh" "$PWD/scripts" "$PWD/.idea/inspectionProfiles/Scouting.xml" /tmp/scouting-inspections-scripts -v2
   ```
3. **Frontend TypeScript, Vitest & Synthetic Pages Build** (or Run Config `Vitest Suite (Data + Veto Matrix)`):
   ```sh
   cd web && npm test && npm run build:pages
   ```
4. **Zero-Leak & Secret Audit**:
   ```sh
   git ls-files --cached --ignored --exclude-standard -- :/
   gitleaks detect --source . --no-banner
   ```
