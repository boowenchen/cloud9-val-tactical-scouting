# Cloud9 VAL scouting ETL

Run locally with uv and Python 3.12. Keep the licensed GRID clone outside this repository.
The reader uses `STL_DATA_DIR`, which defaults to `/home/ubuntu/dev/data/cloud9-grid`.
Only use the data for the licensed hackathon. Keep the source files and all derived data
local and out of version control.

```sh
uv sync --locked
uv run python etl/build_val_scouting.py --limit 10
uv run python -m unittest -v
uv run python etl/build_val_scouting.py
uv run python -m unittest -v
```

Smoke builds go in `derived/smoke/web-data/`. The full build writes three files in
`derived/web-data/`. The test suite runs synthetic replay tests and validates each
available build against the local CSV indexes.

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

Both output files use the same row-major grid. The origin is the minimum x and y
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
