"""Synthetic events only. Optionally validate local, ignored build outputs."""

import base64
import json
import unittest
from collections import Counter
from unittest.mock import patch

from etl import build_val_scouting as etl


def event(kind, actor="p", target="ability", *, full=False, eid="event"):
    return etl.Event(eid, kind, etl.Entity(actor), etl.Entity(target), full)


def game(*players):
    return etl.Game(
        "g",
        [
            etl.Team("a", list(players), "attacker", 14000),
            etl.Team(
                "b",
                [etl.Player("q", etl.Point(1600, 1000), character={"id": "other"})],
                "defender",
                23000,
            ),
        ],
    )


def player(x=100, op=False):
    items = [etl.Item("operator")] if op else []
    return etl.Player("p", etl.Point(x, 1000), etl.Inventory(items), {"id": "agent"}, True)


def envelope(*events):
    return etl.Envelope("2026-01-01T00:00:00Z", list(events))


class TestReplay(unittest.TestCase):
    def test_interrupted_attempt_does_not_count_toward_score_or_buys(self):
        def attempt(scored):
            start = game(player())
            start.map = {"bounds": {"min": {"x": 0, "y": 0}, "max": {"x": 2000, "y": 2000}}}
            log = [
                ("", event("game-started-round", full=True), start),
                (
                    "2026-01-01T00:00:00Z",
                    event("round-ended-freezetime", full=True),
                    game(player(op=not scored)),
                ),
            ]
            if scored:
                log.append(("2026-01-01T00:00:25Z", event("team-won-round"), None))
            log.append(("2026-01-01T00:00:25Z", event("game-ended-round", full=True), game(player())))
            return log

        data = etl.Aggregates()
        meta = {
            "map": "map",
            "game_id": "g",
            "team1_id": "a",
            "team2_id": "b",
            "team1_score": "1",
            "team2_score": "0",
        }
        etl.replay(attempt(False) + attempt(True), meta, {}, data)
        self.assertEqual(data.stats["unscored_attempts"], 1)
        self.assertEqual(data.stats["rounds"], 1)
        self.assertEqual(data.stats["operator_rounds"], 0)
        self.assertEqual(data.profiles["a", "map"]["buys"], 0)
        with self.assertRaises(ValueError):
            etl.replay(attempt(True) + attempt(True), meta, {}, etl.Aggregates())

    def test_only_valid_sessions_enter_jobs(self):
        data = {
            "val/series.csv": [{"series_id": "one"}, {"series_id": "two"}],
            "meta/games.csv": [
                {"series_id": "one", "game_id": "g", "session": "1", "session_valid": "False"},
                {"series_id": "one", "game_id": "g", "session": "2", "session_valid": "True"},
            ],
        }
        with patch.object(etl, "rows", side_effect=data.__getitem__):
            first, second = etl.jobs(None)
        self.assertEqual(list(first[1]), [(2, "g")])
        self.assertFalse(second[1])

    def test_carry_and_two_teams_in_same_round(self):
        result = etl.Aggregates()
        opening = game(player(op=True))
        opening.teams[1].players[0].inventory = etl.Inventory([etl.Item("operator")])
        events = [
            ("", event("game-started-round", full=True), game(player(op=True))),
            ("2026-01-01T00:00:00Z", event("round-ended-freezetime", full=True), opening),
        ]
        meta = {"map": "map", "game_id": "g", "team1_id": "a", "team2_id": "b"}
        etl.play_round(events, etl.Snapshot(), etl.Grid(0, 0, 2000, 2000), meta, {}, {}, result)
        self.assertEqual(result.stats["operator_rounds"], 1)
        self.assertEqual(result.stats["operator_team_rounds"], 2)
        self.assertEqual(result.profiles["a", "map"]["carried"], 1)
        self.assertEqual(result.profiles["a", "map"]["buys"], 0)
        self.assertEqual(result.profiles["b", "map"]["buys"], 1)

    def test_id_merge_and_full_reset(self):
        state = etl.Snapshot()
        state.merge(game(player(op=True)), True)
        state.merge(etl.Game("g", [etl.Team("a", [etl.Player("p", etl.Point(44, 55))])]), False)
        self.assertEqual(state.holders, {"p"})
        self.assertEqual(state.teams, {"p": "a", "q": "b"})
        self.assertEqual(state.agents["p"], "agent")
        self.assertEqual(state.positions["p"].x, 44)
        state.merge(game(player()), True)
        self.assertFalse(state.holders)

    def test_dual_session_and_game_reversal(self):
        feed = event("grid-started-feed")
        start = event("series-started-game", target="g")
        stream = [
            envelope(feed, start, event("series-!started-game", target="g")),
            envelope(feed, start, event("player-used-ability")),
        ]
        stats = Counter()
        logs = etl.histories(stream, {(1, "g"): {}, (2, "g"): {}}, stats)
        self.assertEqual(stats["sessions"], 2)
        self.assertEqual(list(logs), [(2, "g")])
        self.assertEqual(len(logs[2, "g"]), 2)
        self.assertFalse(etl.histories(stream, {(1, "g"): {}}, Counter()))

    def test_reverse_matching_action_and_round(self):
        log = []
        for action in (
            event("game-started-round"),
            event("player-purchased-item"),
            event("player-purchased-item", actor="q"),
            event("player-!purchased-item"),
        ):
            etl.record(log, "", action, None)
        self.assertEqual([e.actor.id for _, e, _ in log], ["p", "q"])
        etl.record(log, "", event("game-!started-round"), None)
        self.assertEqual(log, [])

    def test_grid_edges_and_windows(self):
        g = etl.Grid(-500, -1000, 750, 0)
        self.assertEqual((g.width, g.height), (3, 2))
        self.assertEqual(g.cell(-500, -1000), 0)
        self.assertEqual(g.cell(0, -500), 4)
        self.assertEqual(g.cell(750, 0), 5)
        self.assertIsNone(g.cell(751, 0))
        self.assertEqual(list(map(etl.window, [0, 19.999, 20, 39.999, 40, 90])), [0, 0, 1, 1, 2, 2])

    def test_quality_threshold(self):
        nearby = {"offset_ms": -800}
        cast = {
            "quality": "gap_exceeded",
            "frame_before": nearby,
            "frame_after": {"offset_ms": 2000},
            "interpolated": {"bad": True},
        }
        self.assertIsNone(etl.frame(cast, 500))
        self.assertIs(etl.frame(cast, 1200), nearby)
        cast.update(quality="missing_both", frame_before=None, frame_after=None)
        self.assertIsNone(etl.frame(cast, 1200))

    def test_distinct_rounds_trigger_and_sightline(self):
        result = etl.Aggregates()
        kill = event("player-killed-player", target="q")
        kill.actor.stateDelta = etl.Delta(etl.KillDelta({"operator": 1}))
        sample = {"position": {"x": 100, "y": 1000}, "view": {"x": 1, "y": 0, "z": 0}}
        casts = {key: ("g", "p", sample) for key in ("one", "two")}
        casts["wrong"] = ("g", "q", sample)
        events = [
            ("", event("game-started-round", full=True), game(player())),
            ("2026-01-01T00:00:00Z", event("round-ended-freezetime", full=True), game(player(op=True))),
            *[("2026-01-01T00:00:20Z", event("player-used-ability", eid=key), None) for key in casts],
            ("2026-01-01T00:00:41Z", kill, None),
        ]
        meta = {"map": "map", "game_id": "g", "team1_id": "a", "team2_id": "b"}
        etl.play_round(
            events,
            etl.Snapshot(),
            etl.Grid(0, 0, 2000, 2000),
            meta,
            casts,
            {"a": ("attacker", 12000), "b": ("attacker", 21000)},
            result,
        )
        self.assertEqual(result.stats["ability_events_joined"], 2)
        self.assertEqual(result.stats["id_mismatches"], 1)
        self.assertEqual(result.stats["operator_rounds"], 1)
        self.assertEqual(result.profiles["a", "map"]["after_eco_buys"], 1)
        self.assertEqual(result.profiles["b", "map"]["after_non_eco"], 0)
        self.assertEqual(result.lines["a", "map", 2, 8][:4], [1, 1, 1500, 0])
        self.assertEqual(len(result.positions), 3)
        grid = etl.utility(result)["grids"][0]
        self.assertEqual(grid[4:7], [1, 1, [8, 2, 1]])
        self.assertEqual(list(base64.b64decode(grid[7])), [255, 128, 128])

        self.assertEqual(etl.sides(result)["grids"], [[1, 1, [2], []]])

    def test_mixed_side_aim_and_counts(self):
        result = etl.Aggregates()
        key = ("a", "map", "agent", "ability", 12)
        result.attack_uses[key[:4]] = 1
        result.attack_agents[key[:3]] = 3
        result.cells[key] = [3, 2, 1, 0, -2]
        result.attack_cells[key] = [2, 1, 0, 0, -2]
        self.assertEqual(
            etl.sides(result)["grids"],
            [[1, 3, [2], [1, 128, 128, 1, 255, 128, 128]]],
        )

    def test_league_excludes_focal_team(self):
        data = etl.Aggregates()
        for team, n, r in [("a", 10, 5), ("b", 100, 10)]:
            data.agents[team, "map", "agent"] = n
            data.cells[team, "map", "agent", "ability", 3] = [r, r, 0, 0, 0]
        self.assertEqual(
            etl.utility(data)["anomalies"], [["a", "map", 40.0, "agent", "ability", 3, 5, 10, 10, 100]]
        )


class TestOutput(unittest.TestCase):
    def check_build(self, directory, limit):
        def read(name):
            payload = json.loads((directory / (name + ".json")).read_bytes())
            self.assertEqual(payload["schema"], 1)
            return payload

        index = read("index")
        utility = read("utility_heatmaps")
        operators = read("operator_profiles")
        counts = index["counts"]
        jobs = etl.jobs(limit)
        games = [g for _, group in jobs for g in group.values()]
        self.assertEqual(counts["series_processed"], len(jobs))
        self.assertEqual(counts["supplements"], sum(bool(r["ability_supplement"]) for r, _ in jobs))
        self.assertEqual(counts["valid_series"], sum(bool(group) for _, group in jobs))
        self.assertEqual(counts["valid_games"], len(games))
        self.assertEqual(
            counts["rounds"], sum(int(g["team1_score"]) + int(g["team2_score"]) for g in games)
        )
        self.assertEqual(sum(t["games"] for t in index["teams"]), 2 * len(games))
        self.assertEqual(sum(m["games"] for m in index["maps"]), len(games))
        self.assertEqual(sum(t["series"] for t in index["tournaments"]), counts["valid_series"])
        limits = {m["name"]: m["columns"] * m["rows"] for m in index["maps"]}
        teams = {t["id"] for t in index["teams"]}
        total = 0
        for t, m, agent, ability, x, y, cells, aim in utility["grids"]:
            self.assertTrue(t in teams and agent and ability and 0 < x <= y)
            self.assertEqual(len(cells) % 3, 0)
            self.assertEqual(len(base64.b64decode(aim, validate=True)), len(cells))
            for cell, n, r in zip(cells[::3], cells[1::3], cells[2::3]):
                self.assertTrue(0 <= cell < limits[m] and 0 < r <= x and r <= n)
                total += n
        self.assertEqual(total, counts["casts_gridded"])
        self.assertEqual(
            total + counts.get("no_frame", 0) + counts.get("outside_bounds", 0),
            counts["ability_events_joined"],
        )
        for _, _, delta, _, _, _, x, y, other, denom in utility["anomalies"]:
            self.assertEqual(delta, round(100 * (x / y - other / denom), 2))

        profiles = operators["profiles"]
        by_team_map = Counter()
        for g in games:
            rounds = int(g["team1_score"]) + int(g["team2_score"])
            for key in ("team1_id", "team2_id"):
                by_team_map[g[key], g["map"]] += rounds
        self.assertEqual({(p["team_id"], p["map"]): p["rounds"] for p in profiles}, by_team_map)
        self.assertEqual(
            sum(p["rounds"] for p in profiles), 2 * (counts["rounds"] - counts.get("missing_freeze", 0))
        )
        self.assertEqual(sum(p["operator_rounds"] for p in profiles), counts["operator_team_rounds"])
        for p in profiles:
            self.assertIn(p["team_id"], teams)
            self.assertTrue(p["buys"] <= p["opening"] <= p["operator_rounds"] <= p["rounds"])
            self.assertEqual(p["attacker_buys"] + p["defender_buys"], p["buys"])
            self.assertEqual(p["attacker_rounds"] + p["defender_rounds"], p["rounds"])
            for trigger in ("after_eco", "after_non_eco"):
                self.assertLessEqual(p.get(trigger + "_buys", 0), p.get(trigger, 0))
            self.assertEqual(len(p["windows"]), 3)
            for w in p["windows"]:
                self.assertLessEqual(w["rounds"], p["operator_rounds"])
                for field, stride, offset in (("positions", 2, 1), ("sightlines", 5, 2)):
                    self.assertEqual(len(w[field]) % stride, 0)
                    self.assertTrue(all(0 <= c < limits[p["map"]] for c in w[field][::stride]))
                    self.assertTrue(all(0 < n <= w["rounds"] for n in w[field][offset::stride]))
        for c in operators["cards"]:
            self.assertTrue(0 < c["evidence"][0] <= c["evidence"][1])
        if limit is None:
            home = {t["id"]: t["name"] for t in index["teams"] if t["cloud9"]}
            self.assertEqual(set(home.values()), etl.CLOUD9_NAMES)
            self.assertEqual(
                {(c["for_team_id"], c["type"]) for c in operators["cards"]},
                {(t, mode) for t in home for mode in ("Anti-Strat", "Self-Scouting")},
            )
            self.assertLess(sum(path.stat().st_size for path in directory.glob("*.json")), 15_000_000)

    @unittest.skipUnless((etl.OUTPUT / "index.json").exists(), "Run the full build first")
    def test_full(self):
        self.check_build(etl.OUTPUT, None)

    @unittest.skipUnless(
        (etl.OUTPUT.parent / "smoke/web-data/index.json").exists(), "Run a smoke build first"
    )
    def test_smoke(self):
        path = etl.OUTPUT.parent / "smoke/web-data"
        limit = json.loads((path / "index.json").read_bytes())["counts"]["series_processed"]
        self.check_build(path, limit)
