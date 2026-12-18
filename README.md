# Cloud9 VAL Tactical Scouting

[Live Real 857-Series Aggregate Demo (Cloudflare Pages)](https://cloud9-val-scouting.pages.dev/) ·
[Public Synthetic Demo (GitHub Pages + Local GRID Loader)](https://boowenchen.github.io/cloud9-val-tactical-scouting/) ·
[1080p Public Demo Video (Full 857-Series GRID Run)](https://youtu.be/t4jdIbXUCao) ·
[JetBrains IDE & AI Workflow Showcase](AI_SHOWCASE.md) ·
[Junie Guidelines](.junie/guidelines.md) ·
[Source code](https://github.com/boowenchen/cloud9-val-tactical-scouting) · [MIT license](LICENSE)

**Cloud9 × JetBrains Sky’s The Limit 2026 · Category 1 (VAL/GC)**

This dashboard helps VALORANT and Game Changers coaches decide which rounds to
review before a match. Compare an opponent’s utility origins with the rest of
the field using Bonferroni-adjusted Fisher exact tests, filter by Role and
Agent, inspect Operator timing windows alongside mid-round pickup/transfer and
phase anchor shifts, evaluate all maps in the **Pre-Match Veto & Vulnerability
Matrix**, and print a brief with the evidence behind each proposed adjustment. Switch to Self-Scouting
to look for predictable patterns in your own play.

## Try the interactive demo

The public site opens in **Synthetic Demo Mode (No GRID Data)**. All teams,
counts and coordinates in the demo are fictional. No account or download is required.

1. Start on **Haven** against **Opponent Alpha (Synthetic Demo)**. Select the
   **Paranoia** card to see its origin near C Window. In this simulation, the
   team casts there in 29 of 96 Omen rounds, compared with 6 of 192 for its
   peers. The gap of 27.1 percentage points makes this a useful spot to review.
2. Toggle **Attack** and **Defense**. The brief shows how often the pattern
   repeats on each side and suggests a response to test in practice.
3. Try **Ascent**, switch to **Operator**, and compare the three time windows.
   Select **Self-Scouting** to review Cloud9’s fictional tendencies. **Export brief**
   opens the browser print dialog for printing or saving a PDF.

## Reproduce the full GRID run locally

Only authorized participants and judges with licensed data should use this path.
Keep the official data clone outside the project. Set the path below to the
directory containing `val/`, `meta/` and `val-ability-supplements/`.

**One-time setup** requires Python 3.12, [uv](https://docs.astral.sh/uv/), Node 24
and npm. From the repository root in a POSIX shell, run the following.

```sh
uv sync --locked && . .venv/bin/activate
npm ci --prefix web
```

**Two commands** reproduce the aggregates and build the dashboard. Use the
activated environment from setup.

```sh
GRID_DATA_DIR=/absolute/path/to/cloud9-grid python3 scripts/build_aggregates.py
cd web && npm run build
```

The first command replays the 857-series input and writes four private JSON
files into `derived/web-data/`. The series counter in the header counts valid
series. The second builds a portable, synthetic-only site in `web/dist/`.
Choose either way to view the full run.

- **Browser import** — Open the interactive demo in a browser with folder
  selection support, such as Chrome or Edge. Click **Load Local derived/ Folder**
  and select `derived/` or `derived/web-data/`. The picker also accepts a flat
  folder containing `index.json`, `utility_heatmaps.json`, `utility_sides.json`
  and `operator_profiles.json`. Only these files are read. The browser may
  call the selection an upload. Processing happens in memory in this tab, with
  no upload or persistent storage. Verify the **857 series processed** badge.
  Reset or reload to discard the selection. Keep any printed brief private.
- **Private preview** — From `web/`, run `npm run preview` and open the local
  URL. Vite serves the four files at `./derived/` directly from
  `web/public/derived/`, its `web-data/` subfolder or the root
  `derived/web-data/`, in that order. `npm run dev` uses the same lookup.
  Keep these servers restricted to authorized users. When the index is absent
  the app falls back to `./demo/`. Older exports without `utility_sides.json`
  support combined heatmaps only.

The original `STL_DATA_DIR` variable is supported when `GRID_DATA_DIR` is unset.
The default is `~/dev/data/cloud9-grid`. Add `--limit 10` to the Python command
for a smoke run under `derived/smoke/web-data/`, which the folder loader skips
when you choose the parent `derived/`.

## Public build and tests

No GRID clone is needed for the demo. After installing web dependencies, run
`cd web && npm run build:pages && npm run preview:pages` to preview the public
experience locally. All static builds disable Vite’s automatic public-directory
copy, clear the output directory and generate fresh demo files from math alone.
Map and agent images load up front so local selections generate no requests.
Regenerate the checked-in fixtures with `python3 scripts/generate_synthetic_demo.py`
from the project root.

Select **GitHub Actions** under **Settings → Pages → Build and deployment** in
GitHub. The [Pages workflow](.github/workflows/deploy-pages.yml) runs on pushes to
`main` or manual dispatch. It tests the app, checks the build contents and
publishes only `web/dist/`. Never publish the project root or `web/public/`.

```sh
uv run --with pytest pytest
cd web && npm test && npm run build
```

Python checks replay behavior and fixture reproducibility. Vitest checks the
loader, grid decoding, denominators, side splits, Operator windows and league
comparisons. Both suites add local integration checks when exports exist.

## Methodology and JetBrains tooling

The replay reconciles round attempts against final scores, joins casts to
player positions and groups observations into 5 m cells. A coach can compare
the share of eligible rounds with a cast from a particular cell against all
other teams on that map. The brief ranks repeated origins by side and pairs
them with suggestions for VOD review. Separate inventory snapshots estimate
Operator buys and show whether they follow an eco.

### JetBrains IDE & AI Workflow Bonus

See [**`AI_SHOWCASE.md`**](AI_SHOWCASE.md) for the complete breakdown of our
**JetBrains PyCharm 2025.3** setup, structured AI-assisted engineering workflow
(857-series streaming Zstd ETL, statistical anti-strat/self-scouting delta
engine, synthetic public mode + offline GRID loader), and automated test gates
(`15/15` pytest, `14/14` Vitest) plus repository-scoped [`.junie/guidelines.md`](.junie/guidelines.md).

- **Shared PyCharm inspection profile**: [`.idea/inspectionProfiles/Scouting.xml`](.idea/inspectionProfiles/Scouting.xml)
  enforces `PyArgumentListInspection`, `PyTypeCheckerInspection`,
  `PyUnusedLocalInspection`, and `PyUnboundLocalVariableInspection`.
- **Shared PyCharm run configurations**: [`.idea/runConfigurations/`](.idea/runConfigurations/)
  provides one-click targets for the `pytest` suite, deterministic synthetic
  fixture generation, and 10-series local GRID smoke replays.
- **Zero GRID data leak check** (must return 0 lines):

```sh
git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'
```

To repeat the inspections with PyCharm’s command-line tools on Linux, run the
following from the repository root:

```sh
"$PYCHARM_HOME/bin/inspect.sh" "$PWD/scripts" "$PWD/.idea/inspectionProfiles/Scouting.xml" /tmp/scouting-inspections -v2
```

## Data rights

The [MIT license](LICENSE) covers original project code. The official GRID
feeds, supplements, metadata, documentation and private exports remain subject
to the data repository’s separate `LICENSE.md`. Use them only for the authorized
hackathon purpose during the license period. Never commit, upload, redistribute
or publicly host them. Stop using them when the license expires or ends early.
Third-party artwork and trademarks remain with their owners.

## Reading the scouting brief

Anti-Strat studies the selected opponent across all its games on the selected
map. Self-Scouting studies the selected Cloud9 roster. Choose a comparison card
to locate its 5 m cell, or hover a cell to inspect evidence. Zoom and drag to
pan. Export brief opens the print dialog with the active layer and map-wide
scouting brief. The attack and defense recommendations are coaching suggestions
based on repeated origins. Each uses at least two hits and five eligible agent
rounds, ranking hits divided by eligible rounds plus ten to downweight small
samples. The economy card compares same-side buy transitions.

The map uses the nearest named callout to each cell center. Boundaries and
names are approximate. Density is smoothed and scaled within each view.
Utility arrows show representative high-volume directions and the selected
cell. These are top-down projections of cast-weighted 3D means. Operator
arrows use the recorded mean displacement. Late rounds are selected by elapsed
time, regardless of whether the spike was planted.

The league panel uses the ETL's map-wide comparisons on both sides. A
significance badge requires an upper-tail Fisher exact test with Bonferroni
adjustment for the number of map cells times the number of observed
agent–ability pairs on that map, at 0.05. Within-series correlation can affect
the test. Treat these flags as review priorities.

### Visual sources

Map diagrams, thumbnails, coordinate transforms, rounded callout positions and
agent portraits come from [VALORANT-API maps](https://valorant-api.com/v1/maps)
and [agents](https://valorant-api.com/v1/agents?isPlayableCharacter=true).
The [Cloud9 mark](https://commons.wikimedia.org/wiki/File:Cloud9_Logo_2023.svg)
and [Sentinels mark](https://www.vlr.gg/team/2/sentinels) identify teams.
Game artwork and trademarks belong to their respective owners. These local
visual assets are separate from GRID exports. No remote requests are needed
when scouting.

## Replay and coverage

The three worker processes stream zstd records through a typed JSON decoder. A worker
holds one series' supplement lookup and the selected event fields needed for rollback.
Only aggregate counts and vector sums return to the parent. No decompressed feeds are
written to disk.

The series CSV determines file order. The eligible game key is the series ID, feed
session number and game ID from VAL game metadata with `session_valid=True`. Each
`grid-started-feed` advances the session counter. A rollback cancels the last matching
action by actor and target, a reversed round start discards that attempt and a reversed
game start drops that game. Replay uses complete snapshots at structural events and
updates partial observations by ID. Some technical interruptions produce a round
ending without a winner. When a game has more endings than the final score total,
the replay excludes attempts without a surviving `team-won-round` event. The build
fails if a game's completed round count still disagrees with its final score.

`index.json` lists teams, maps with bounds in cm, parent tournaments and counts.
`series_processed` includes invalid feeds. `valid_series` counts series contributing
games. `operator_rounds` counts each round once even if both teams held an Operator.
`operator_team_rounds` counts each team once per such round.

## Utility heatmaps

The join requires an in-feed supplement with matching event, game and player IDs in
the series. `ability_events_joined` includes matches without a usable position.
`casts_gridded` excludes missing or stale frames and out-of-bounds coordinates.
`unmatched_supplements` counts unjoined in-feed records for eligible games, including
reversed events and unscored attempts. The preferred position and view come from interpolation. For gaps
use the closest frame within 500 ms, extended to 1,200 ms in 2025 VCT Americas
where movement was sampled less often. A fresh before-only frame can use the
supplement's extrapolation. Casts include pre-round utility during freeze time.

`utility_heatmaps.json` describes the tuple order in `columns`. Each row covers
one team, map, agent and ability. Divide `used_rounds` by `agent_rounds` for the
share of team rounds with that agent and at least one usable cast. The sparse
`cells` array repeats triples of cell ID, casts and distinct rounds. Multiple
casts in one round may occupy multiple cells. Never sum cell round counts to
obtain the total rounds.

`utility_sides.json` follows the exact order of the utility grids and cells.
It contains attack used rounds, attack agent rounds, attack casts per cell
and a flat array for cells containing casts from both sides. Each mixed cell
stores its attack round count followed by attack and defense mean XYZ bytes.
Subtract attack counts from the combined totals for defense. A single-side
cell reuses the combined round count and vector. Freeze-end sides apply to
all casts in the attempt, including freeze time.

Utility and Operator data use the same row-major grid. The origin is the minimum x and y
of the map, and both axes increase in GRID coordinates. Each cell spans 500 cm,
clipped to the map at the outer edge. This browser example returns normalized
cell centers and the mean 3D aim vector for each cell. Vector length reflects
directional agreement. These rays describe cast direction only. Landing points
are unavailable.

```js
function decodeGrid(row, map) {
  const [, , , , , , cells, aim] = row
  const bytes = atob(aim)
  const {xmin, xmax, ymin, ymax} = map.bounds
  const center = (i, span) => (500*i + Math.min(span, 500*(i+1))) / (2*span)
  return Array.from({length: cells.length / 3}, (_, i) => {
    const [id, casts, rounds] = cells.slice(3*i, 3*i+3)
    const x = center(id % map.columns, xmax-xmin)
    const y = center(Math.floor(id / map.columns), ymax-ymin)
    const view = [0,1,2].map(j => (bytes.charCodeAt(3*i+j)-128)/127)
    return {x, y, casts, rounds, view}
  })
}
```

`anomalies` shows up to three largest positive percentage-point differences per
team and map. Each compares the team's cell round rate to all other teams pooled
on that map with the same agent, ability and cell. Require 10 team agent rounds,
50 comparison agent rounds, 3 team rounds in the cell and at least +5 points.
Both fractions are included. These are descriptive differences.

## Operator profiles

`operator_profiles.json` contains team/map profiles. The feed supports purchase
estimates through inventory snapshots. A buy round has a net increase in team
Operator count between round start and freeze end. `new_units` sums the increases.
`opening` and `carried` count rounds with opening inventory and retained inventory
respectively. Team-level counts avoid treating a teammate transfer as a purchase.
A carry and an additional buy can coincide.

An eco is a team loadout below 15,000 credits at freeze end. Transition counts
pair consecutive rounds on the same side. Use `after_eco_buys / after_eco` and
`after_non_eco_buys / after_non_eco` to compare rates. Cards rank observed buy
rates with at least five eligible rounds. Anti-Strat cards select teams that faced
the highlighted team on the map and use those opponents' entire map samples.
Self-Scouting uses the highlighted team's own sample.

Live time starts at freeze end. The windows are [0,20), [20,40) and [40,∞) seconds
of elapsed feed time. Holding evidence comes from inventory, item changes and
confirmed Operator kills. Positions count distinct rounds observing a living
holder in a cell within a window. Sampling follows feed events, so coverage varies.
The sightline vector is the average 2D killer-to-victim displacement in cm for
confirmed Operator kills from the cell. It estimates observed engagement direction.
The feed provides no continuous crosshair trace. Read the two stride fields for
the flat array formats.
