"""Stream GRID's local VAL feeds and export aggregate-only scouting data."""

import argparse
import csv
import io
import math
import os
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from multiprocessing import Pool
from pathlib import Path

import msgspec
import zstandard

DATA = (
    Path(
        os.getenv("GRID_DATA_DIR") or os.getenv("STL_DATA_DIR") or Path.home() / "dev/data/cloud9-grid"
    )
    .expanduser()
    .resolve()
)
PROJECT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT / "derived" / "web-data"
CLOUD9_NAMES = {"Cloud9", "Cloud9 GC"}
BIN = 500  # centimetres
ECO = 15000  # team loadout, credits


# Project only fields used by the replay. In particular, skip historical segments
# and the repeated series/actor/target snapshots in large full-state events.
class Item(msgspec.Struct):
    id: str
    quantity: int = 1


class Inventory(msgspec.Struct):
    items: list[Item]


class Point(msgspec.Struct):
    x: float
    y: float


class Player(msgspec.Struct):
    id: str
    position: Point | None = None
    inventory: Inventory | None = None
    character: dict | None = None
    alive: bool | None = None


class Team(msgspec.Struct):
    id: str
    players: list[Player] = []
    side: str | None = None
    loadoutValue: int | None = None


class Game(msgspec.Struct):
    id: str
    teams: list[Team] = []
    map: dict | None = None


class State(msgspec.Struct):
    games: list[Game] = []


class KillDelta(msgspec.Struct):
    weaponKills: dict | None = None


class Delta(msgspec.Struct):
    game: KillDelta | None = None


class Entity(msgspec.Struct):
    id: str | None = None
    stateDelta: Delta | None = None


class Event(msgspec.Struct):
    id: str
    type: str
    actor: Entity
    target: Entity
    includesFullState: bool
    seriesState: State | None = None


class Envelope(msgspec.Struct):
    occurredAt: str
    events: list[Event]


def rows(path):
    with (DATA / path).open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            if row.get("title", "val") == "val":
                yield row


def stream(path, schema=dict):
    decode = msgspec.json.Decoder(schema).decode
    with io.BufferedReader(zstandard.open(DATA / path, "rb"), 256 * 1024) as f:
        for line in f:
            yield decode(line)


def frame(cast, tolerance):
    if cast["quality"] == "ok":
        return cast["interpolated"]
    frames = [cast["frame_before"], cast["frame_after"]]
    nearest = min(filter(None, frames), key=lambda f: abs(f["offset_ms"]), default=None)
    if nearest and abs(nearest["offset_ms"]) <= tolerance:
        if cast["quality"] == "missing_after":
            return cast["interpolated"] or nearest
        return nearest
    return None


def supplement(row, valid, stats):
    casts = {}
    if not row["ability_supplement"]:
        return casts
    stats["supplements"] += 1
    low_rate = row["event"].startswith("VCT Americas") and row["event"].endswith("2025")
    for c in stream(row["ability_supplement"]):
        if c["in_grid"] and c["game_id"] in valid and c["series_id"] == row["series_id"]:
            casts[c["grid_event_id"]] = (
                c["game_id"],
                c["player_id"],
                frame(c, 1200 if low_rate else 500),
            )
    return casts


@dataclass(frozen=True)
class Grid:
    xmin: float
    ymin: float
    xmax: float
    ymax: float

    @classmethod
    def from_map(cls, m):
        lo, hi = m["bounds"]["min"], m["bounds"]["max"]
        return cls(lo["x"], lo["y"], hi["x"], hi["y"])

    @property
    def width(self):
        return math.ceil((self.xmax - self.xmin) / BIN)

    @property
    def height(self):
        return math.ceil((self.ymax - self.ymin) / BIN)

    def cell(self, x, y):
        if not (self.xmin <= x <= self.xmax and self.ymin <= y <= self.ymax):
            return None
        col = min(self.width - 1, int((x - self.xmin) / BIN))
        row = min(self.height - 1, int((y - self.ymin) / BIN))
        return row * self.width + col


def record(history, timestamp, event, game):
    """Cancel matching events before replay, including their state changes."""
    if "-!" in event.type:
        original = event.type.replace("-!", "-", 1)
        for i in reversed(range(len(history))):
            prev = history[i][1]
            if (prev.type, prev.actor.id, prev.target.id) == (
                original,
                event.actor.id,
                event.target.id,
            ):
                if original == "game-started-round":
                    del history[i:]
                else:
                    history.pop(i)
                return
    else:
        event.seriesState = None  # keep only the current game's projection
        history.append((timestamp, event, game))


def histories(envelopes, games, stats):
    session = 0
    active = None
    logs = {}
    for env in envelopes:
        for event in env.events:
            kind = event.type
            if kind == "grid-started-feed":
                session += 1
                stats["sessions"] += 1
                active = None
            elif kind == "series-started-game":
                active = (session, event.target.id)
            elif kind == "series-!started-game":
                logs.pop((session, event.target.id), None)
                active = None
            if active not in games:
                continue
            states = event.seriesState.games if event.seriesState else ()
            game = next((g for g in states if g.id == active[1]), None)
            record(logs.setdefault(active, []), env.occurredAt, event, game)
            if kind == "series-ended-game":
                active = None
    return logs


@dataclass
class Snapshot:
    teams: dict = field(default_factory=dict)
    agents: dict = field(default_factory=dict)
    sides: dict = field(default_factory=dict)
    loadouts: dict = field(default_factory=dict)
    positions: dict = field(default_factory=dict)
    holders: set = field(default_factory=set)
    dead: set = field(default_factory=set)

    def merge(self, game, full):
        if not game:
            return
        if full:
            self.__init__()
        for team in game.teams:
            if team.side is not None:
                self.sides[team.id] = team.side
            if team.loadoutValue is not None:
                self.loadouts[team.id] = team.loadoutValue
            for p in team.players:
                self.teams[p.id] = team.id
                if p.character:
                    self.agents[p.id] = p.character["id"]
                if p.position:
                    self.positions[p.id] = p.position
                if p.alive is not None:
                    (self.dead.discard if p.alive else self.dead.add)(p.id)
                if p.inventory:
                    for item in p.inventory.items:
                        if item.id == "operator":
                            (self.holders.add if item.quantity > 0 else self.holders.discard)(p.id)


def add_vector(cells, key, vector, first):
    v = cells.setdefault(key, [0, 0, 0.0, 0.0, 0.0])
    v[0] += 1
    v[1] += int(first)
    for i, value in enumerate(vector, 2):
        v[i] += value


@dataclass
class Aggregates:
    stats: Counter = field(default_factory=Counter)
    grids: dict = field(default_factory=dict)
    agents: Counter = field(default_factory=Counter)
    uses: Counter = field(default_factory=Counter)
    cells: dict = field(default_factory=dict)
    attack_cells: dict = field(default_factory=dict)
    attack_agents: Counter = field(default_factory=Counter)
    attack_uses: Counter = field(default_factory=Counter)
    profiles: dict = field(default_factory=dict)
    positions: Counter = field(default_factory=Counter)
    lines: dict = field(default_factory=dict)
    opponents: Counter = field(default_factory=Counter)
    tournaments: Counter = field(default_factory=Counter)
    teams: Counter = field(default_factory=Counter)
    maps: Counter = field(default_factory=Counter)

    def combine(self, other):
        for name in vars(self):
            dest, src = getattr(self, name), getattr(other, name)
            if isinstance(dest, Counter):
                dest.update(src)
            elif name == "grids":
                for m, grid in src.items():
                    if dest.setdefault(m, grid) != grid:
                        raise ValueError(f"Inconsistent bounds for {m}")
            elif name == "profiles":
                for key, profile in src.items():
                    dest.setdefault(key, Counter()).update(profile)
            else:
                for key, v in src.items():
                    if key in dest:
                        for i, value in enumerate(v):
                            dest[key][i] += value
                    else:
                        dest[key] = v


def window(seconds):
    return 0 if seconds < 20 else 1 if seconds < 40 else 2


def operator_kill(event):
    delta = event.actor.stateDelta
    return (
        event.type == "player-killed-player"
        and delta
        and delta.game
        and (delta.game.weaponKills or {}).get("operator", 0) > 0
    )


def play_round(events, state, grid, meta, casts, previous, result):
    m = meta["map"]
    team_ids = (meta["team1_id"], meta["team2_id"])
    stats = result.stats
    stats["rounds"] += 1
    used, placed, observed, sighted = set(), set(), set(), set()
    operators = set()
    cast_vectors = []
    live = None
    opening = {}
    profiles = {t: result.profiles.setdefault((t, m), Counter()) for t in team_ids}
    for timestamp, event, game in events:
        kind, pid = event.type, event.actor.id
        state.merge(game, event.includesFullState)
        if kind == "game-started-round":
            carry = Counter(state.teams[p] for p in state.holders)
            agents = {(state.teams[p], a) for p, a in state.agents.items()}
            for t, agent in agents:
                result.agents[t, m, agent] += 1
        if kind == "player-used-ability" and event.id in casts:
            gid, player, sample = casts[event.id]
            if gid != meta["game_id"] or player != pid:
                stats["id_mismatches"] += 1
                continue
            stats["ability_events_joined"] += 1
            if sample is None:
                stats["no_frame"] += 1
                continue
            pos, aim = sample["position"], sample["view"]
            cell = grid.cell(pos["x"], pos["y"])
            if cell is None:
                stats["outside_bounds"] += 1
                continue
            key = (state.teams[pid], m, state.agents[pid], event.target.id)
            used.add(key)
            key += (cell,)
            vector = (aim["x"], aim["y"], aim["z"])
            cast_vectors.append((key, vector, key not in placed))
            add_vector(result.cells, key, vector, key not in placed)
            placed.add(key)
            stats["casts_gridded"] += 1
        if event.target.id == "operator":
            if kind in ("player-pickedUp-item", "player-purchased-item"):
                state.holders.add(pid)
            elif kind == "player-dropped-item":
                state.holders.discard(pid)
        if kind == "round-ended-freezetime":
            live = datetime.fromisoformat(timestamp)
            counts = Counter(state.teams[p] for p in state.holders)
            for team, profile in profiles.items():
                side = state.sides[team]
                opening[team] = (side, state.loadouts[team])
                buy = counts[team] > carry[team]
                profile["rounds"] += 1
                profile["opening"] += bool(counts[team])
                profile["carried"] += bool(min(counts[team], carry[team]))
                profile["buys"] += buy
                profile["new_units"] += max(0, counts[team] - carry[team])
                profile[side + "_rounds"] += 1
                profile[side + "_buys"] += buy
                if team in previous and previous[team][0] == side:
                    trigger = "after_eco" if previous[team][1] < ECO else "after_non_eco"
                    profile[trigger] += 1
                    profile[trigger + "_buys"] += buy
        if live is None or kind == "game-ended-round":
            continue
        killed = operator_kill(event)
        if killed:
            state.holders.add(pid)
        if not state.holders:
            continue
        w = window((datetime.fromisoformat(timestamp) - live).total_seconds())
        for p in state.holders - state.dead:
            team = state.teams[p]
            operators.add(team)
            origin = state.positions.get(p)
            if not origin:
                continue
            cell = grid.cell(origin.x, origin.y)
            if cell is None:
                continue
            key = (team, m, w, cell)
            observed.add(key)
            if killed and p == pid:
                target = state.positions.get(event.target.id)
                if target:
                    vec = (target.x - origin.x, target.y - origin.y)
                    add_vector(result.lines, key, vec, key not in sighted)
                    sighted.add(key)
    # Freeze end assigns a side to the whole attempt, including pre-round casts.
    attackers = {t for t, (side, _) in opening.items() if side == "attacker"}
    result.attack_agents.update((t, m, agent) for t, agent in agents if t in attackers)
    result.attack_uses.update(key for key in used if key[0] in attackers)
    for key, vector, first in cast_vectors:
        if key[0] in attackers:
            add_vector(result.attack_cells, key, vector, first)
    result.uses.update(used)
    result.positions.update(observed)
    for t, _, w in {key[:3] for key in observed}:
        profiles[t][f"window_{w}"] += 1
    for t in operators:
        profiles[t]["operator_rounds"] += 1
    stats["operator_team_rounds"] += len(operators)
    stats["operator_rounds"] += bool(operators)
    if live is None:
        stats["missing_freeze"] += 1
    return opening


def replay(log, meta, casts, result):
    m = meta["map"]
    grid = next(Grid.from_map(g.map) for _, _, g in log if g and g.map)
    if result.grids.setdefault(m, grid) != grid:
        raise ValueError(f"Inconsistent bounds for {m}")
    state = Snapshot()
    previous = {}
    start = None
    rounds = 0
    # A technical interruption can end an attempt without awarding a point.
    # In feeds with gaps, keep all completed rounds if the final score agrees.
    expected = int(meta["team1_score"]) + int(meta["team2_score"])
    excess = sum(event.type == "game-ended-round" for _, event, _ in log) > expected
    for i, (_, event, game) in enumerate(log):
        if event.type == "game-started-round":
            start = i
        elif event.type == "game-ended-round" and start is not None:
            attempt = log[start : i + 1]
            if excess and not any(e.type == "team-won-round" for _, e, _ in attempt):
                result.stats["unscored_attempts"] += 1
            else:
                previous = play_round(attempt, state, grid, meta, casts, previous, result)
                rounds += 1
            start = None
        elif start is None:
            state.merge(game, event.includesFullState)
    if rounds != expected:
        raise ValueError(f"Round count disagrees with final score for {meta['game_id']}")
    result.stats["valid_games"] += 1
    result.maps[m] += 1
    teams = (meta["team1_id"], meta["team2_id"])
    result.teams.update(teams)
    for t, opponent in (teams, teams[::-1]):
        result.opponents[t, opponent, m] += rounds


def process(job):
    row, games = job
    result = Aggregates()
    stats = result.stats
    stats["series_processed"] = 1
    stats["valid_series"] = int(bool(games))
    valid = {gid for session, gid in games}
    casts = supplement(row, valid, stats)
    logs = histories(stream(row["file"], Envelope), games, stats)
    if games.keys() != logs.keys():
        raise ValueError(f"Missing valid games for {row['series_id']}")
    for key, log in logs.items():
        replay(log, games[key], casts, result)
    if games:
        result.tournaments[row["event"]] += 1
    stats["unmatched_supplements"] = len(casts) - stats["ability_events_joined"]
    return result


def jobs(limit):
    games = defaultdict(dict)
    for g in rows("meta/games.csv"):
        if g["session_valid"].lower() == "true":
            games[g["series_id"]][int(g["session"]), g["game_id"]] = g
    return [(r, games[r["series_id"]]) for r in list(rows("val/series.csv"))[:limit]]


def index(data):
    teams = {r["team_id"]: r["name"] for r in rows("meta/teams.csv")}
    events = {r["event"]: r["event_tournament_id"] for r in rows("meta/tournaments.csv")}
    return {
        "schema": 1,
        "counts": dict(data.stats),
        "bin_cm": BIN,
        "teams": [
            {"id": t, "name": teams[t], "cloud9": teams[t] in CLOUD9_NAMES, "games": n}
            for t, n in sorted(
                data.teams.items(), key=lambda x: (teams[x[0]] not in CLOUD9_NAMES, teams[x[0]], x[0])
            )
        ],
        "maps": [
            {
                "name": m,
                "games": data.maps[m],
                "bounds": vars(grid),
                "columns": grid.width,
                "rows": grid.height,
            }
            for m, grid in sorted(data.grids.items())
        ],
        "tournaments": [
            {"id": events[e], "name": e, "series": n} for e, n in sorted(data.tournaments.items())
        ],
    }


def utility(data):
    from base64 import b64encode

    totals, league = Counter(), Counter()
    for (_, m, agent), n in data.agents.items():
        totals[m, agent] += n
    for (_, *key), v in data.cells.items():
        league[tuple(key)] += v[1]

    groups, candidates = {}, {}
    for key, (n, rounds, *vector) in sorted(data.cells.items()):
        t, m, agent, ability, cell = key
        denom = data.agents[t, m, agent]
        group = groups.setdefault(key[:4], [[], bytearray()])
        group[0].extend((cell, n, rounds))
        group[1].extend(128 + round(127 * max(-1, min(1, c / n))) for c in vector)
        others = totals[m, agent] - denom
        if denom >= 10 and others >= 50 and rounds >= 3:
            count = league[key[1:]] - rounds
            delta = round(100 * (rounds / denom - count / others), 2)
            if delta >= 5:
                row = [delta, agent, ability, cell, rounds, denom, count, others]
                candidates.setdefault((t, m), []).append(row)

    return {
        "schema": 1,
        "columns": [
            "team_id",
            "map",
            "agent",
            "ability",
            "used_rounds",
            "agent_rounds",
            "cells",
            "aim",
        ],
        "cell_stride": ["cell", "casts", "rounds"],
        "aim_encoding": "base64 xyz bytes per cell, mean view = (byte - 128) / 127",
        "grids": [
            [*key, data.uses[key], data.agents[key[:3]], cells, b64encode(aim).decode()]
            for key, (cells, aim) in groups.items()
        ],
        "anomaly_columns": [
            "team_id",
            "map",
            "delta_pp",
            "agent",
            "ability",
            "cell",
            "team_rounds",
            "team_total",
            "league_rounds",
            "league_total",
        ],
        "anomalies": [
            [*key, *row]
            for key, values in sorted(candidates.items())
            for row in sorted(values, reverse=True)[:3]
        ],
    }


def sides(data):
    """Store just the split, in utility grid and cell order. Pure cells reuse the mean."""
    groups = {}
    for key, (n, _, *vector) in sorted(data.cells.items()):
        group = groups.setdefault(
            key[:4], [data.attack_uses[key[:4]], data.attack_agents[key[:3]], [], []]
        )
        count, rounds, *attack = data.attack_cells.get(key, (0, 0))
        group[2].append(count)
        if 0 < count < n:
            defense = [v - a for v, a in zip(vector, attack)]
            group[3].append(rounds)
            for sums, total in ((attack, count), (defense, n - count)):
                group[3].extend(128 + round(127 * max(-1, min(1, c / total))) for c in sums)
    return {
        "schema": 1,
        "columns": ["attack_used", "attack_agent", "attack_casts", "mixed_cells"],
        "mixed_stride": ["attack_rounds", "ax", "ay", "az", "dx", "dy", "dz"],
        "grids": list(groups.values()),
    }


def cards(data, names):
    result = []
    for c9 in sorted(t for t in data.teams if names[t] in CLOUD9_NAMES):
        for mode in ("Anti-Strat", "Self-Scouting"):
            ranked = []
            for (team, m), p in data.profiles.items():
                if mode == "Anti-Strat":
                    if not data.opponents[c9, team, m]:
                        continue
                elif team != c9:
                    continue
                for trigger, label in (
                    ("defender", "on defense"),
                    ("attacker", "on attack"),
                    ("after_eco", "after an eco"),
                    ("after_non_eco", "after a non-eco"),
                ):
                    total = (
                        p[trigger + "_rounds"] if trigger in ("defender", "attacker") else p[trigger]
                    )
                    buys = p[trigger + "_buys"]
                    if total >= 5 and buys:
                        ranked.append((buys / total, buys, total, team, m, label))
            seen = set()
            for _, buys, total, team, m, label in sorted(ranked, reverse=True):
                if (team, m) in seen:
                    continue
                seen.add((team, m))
                prompt = (
                    "Review early routes against this buy."
                    if mode == "Anti-Strat"
                    else "Review whether opponents can predict this buy."
                )
                result.append(
                    {
                        "for_team_id": c9,
                        "type": mode,
                        "team_id": team,
                        "map": m,
                        "evidence": [buys, total],
                        "text": f"{names[team]} added an Operator in {buys}/{total} rounds "
                        f"{label} on {m.title()}. {prompt}",
                    }
                )
                if len(seen) == 3:
                    break
    return result


def operators(data):
    positions, sightlines = defaultdict(list), defaultdict(list)
    for key, n in sorted(data.positions.items()):
        positions[key[:3]].extend((key[-1], n))
    for key, (n, r, dx, dy, _) in sorted(data.lines.items()):
        sightlines[key[:3]].extend((key[-1], n, r, round(dx / n), round(dy / n)))
    names = {r["team_id"]: r["name"] for r in rows("meta/teams.csv")}
    profiles = []
    for (t, m), profile in sorted(data.profiles.items()):
        p = {"team_id": t, "map": m, **profile}
        p["operator_rounds"] = profile["operator_rounds"]
        p["windows"] = [
            {
                "rounds": p.pop(f"window_{w}", 0),
                "positions": positions[t, m, w],
                "sightlines": sightlines[t, m, w],
            }
            for w in range(3)
        ]
        profiles.append(p)
    return {
        "schema": 1,
        "windows_s": ["0-20", "20-40", "40+"],
        "eco_below_credits": ECO,
        "buy_definition": "Team Operator inventory increased from round start to freeze end",
        "position_stride": ["cell", "rounds"],
        "sightline_stride": ["cell", "operator_kills", "rounds", "mean_dx_cm", "mean_dy_cm"],
        "profiles": profiles,
        "cards": cards(data, names),
    }


def export(data, out):
    out.mkdir(parents=True, exist_ok=True)
    sizes = {}
    for name, builder in (
        ("index", index),
        ("utility_heatmaps", utility),
        ("operator_profiles", operators),
        ("utility_sides", sides),
    ):
        payload = msgspec.json.encode(builder(data))
        path = out / (name + ".json")
        path.write_bytes(payload)
        sizes[path.name] = len(payload)
    return sizes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, help="Smoke test the first N series under derived/smoke/")
    args = parser.parse_args()
    if DATA.is_relative_to(PROJECT):
        parser.error("GRID_DATA_DIR or STL_DATA_DIR must be outside this repository")
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    out = OUTPUT if args.limit is None else PROJECT / "derived" / "smoke" / "web-data"
    start = time.monotonic()
    selected = jobs(args.limit)
    data = Aggregates()
    with Pool(3) as pool:
        for i, result in enumerate(pool.imap(process, selected), 1):
            data.combine(result)
            if i % 50 == 0:
                print(f"{i}/{len(selected)} series in {time.monotonic() - start:.1f}s", flush=True)
    if data.stats["missing_freeze"]:
        raise ValueError("Cannot assign attack and defense without freeze end")
    sizes = export(data, out)
    print(dict(data.stats))
    print(sizes, "total bytes", sum(sizes.values()))
    print(f"Elapsed {time.monotonic() - start:.2f}s")


if __name__ == "__main__":
    main()
