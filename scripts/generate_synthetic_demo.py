"""Generate a deterministic, fictional scouting league. No input files or dependencies."""

import argparse
import base64
import json
import math
from pathlib import Path

DEMO = Path(__file__).resolve().parents[1] / "web/public/demo"
TEAMS = ["Cloud9", "Opponent Alpha", "Opponent Beta"]
ABILITIES = [
    ("sova", "recon-bolt"),
    ("sova", "shock-bolt"),
    ("omen", "dark-cover"),
    ("omen", "paranoia"),
    ("killjoy", "turret"),
    ("killjoy", "nanoswarm"),
    ("jett", "cloudburst"),
    ("breach", "fault-line"),
]
# Two artificial 24 x 24 lattices in the radar coordinate system.
ORIGINS = {"haven": (-4000, -14500), "ascent": (-4500, -10500)}


def cells(seed, inset=0):
    """Rotate a ring of samples around the middle of the board."""
    for i in range(12):
        # Normalize rotations before rounding half-cell boundaries.
        angle = ((seed + i) % 12) * math.pi / 6
        cosine, sine = round(math.cos(angle), 6), round(math.sin(angle), 6)
        x = 12 + round((9 - inset) * cosine)
        y = 12 + round((5 - inset / 2) * sine)
        yield y * 24 + x, cosine, sine


def profile(team, arena, seed):
    windows = []
    for phase in range(3):
        positions, lines = [], []
        for i, (cell, cosine, sine) in enumerate(cells(seed + 2 * phase)):
            positions.extend([cell, 1 + (12 - i) // 3])
            if i < 4:
                lines.extend([cell, 2, 2, round(-1700 * cosine), round(-1700 * sine)])
        windows.append({"rounds": 20 - phase * 4, "positions": positions, "sightlines": lines})
    buys = 9 + seed
    return {
        "team_id": team,
        "map": arena,
        "rounds": 96,
        "operator_rounds": 20,
        "opening": 20,
        "buys": buys,
        "new_units": buys,
        "carried": 20 - buys,
        "attacker_rounds": 48,
        "defender_rounds": 48,
        "attacker_buys": 4,
        "defender_buys": buys - 4,
        "after_eco": 16,
        "after_eco_buys": 6,
        "after_non_eco": 72,
        "after_non_eco_buys": buys - 6,
        "windows": windows,
    }


def generate():
    teams = [
        {"id": f"demo-{i}", "name": f"{name} (Synthetic Demo)", "cloud9": i == 0, "games": 8}
        for i, name in enumerate(TEAMS)
    ]
    maps, grids, splits, profiles, anomalies = [], [], [], [], []
    for m, (arena, (x, y)) in enumerate(ORIGINS.items()):
        maps.append(
            {
                "name": arena,
                "games": 6,
                "columns": 24,
                "rows": 24,
                "bounds": {"xmin": x, "ymin": y, "xmax": x + 12000, "ymax": y + 12000},
            }
        )
        for t, team in enumerate(teams):
            seed = 2 * m + t
            key = [team["id"], arena]
            profiles.append(profile(*key, seed))
            candidates = []
            for j, (agent, ability) in enumerate(ABILITIES):
                # One cast per used round. Each team favors a different cell on the ring.
                flat, attack, mixed, aim = [], [], [], bytearray()
                peak = 19 + (j * 3 + seed) % 13
                for i, (cell, cosine, sine) in enumerate(cells(4 * t + j + m, j % 5)):
                    count = peak if i == 0 else 3
                    n = round(count * (0.7 if (j + seed) % 2 else 0.3))
                    flat.extend([cell, count, count])
                    attack.append(n)
                    vector = [128 - round(105 * cosine), 128 - round(105 * sine), 154]
                    aim.extend(vector)
                    mixed.extend([n, *vector, *vector])
                grids.append(
                    [*key, agent, ability, peak + 33, 96, flat, base64.b64encode(aim).decode()]
                )
                splits.append([sum(attack), 48, attack, mixed])
                # Both peers have exactly three hits at this team's peak.
                delta = round(100 * (peak / 96 - 6 / 192), 2)
                candidates.append([*key, delta, agent, ability, flat[0], peak, 96, 6, 192])
            anomalies.extend(sorted(candidates, reverse=True)[:3])

    casts = sum(row[4] for row in grids)
    counts = {
        "series_processed": 6,
        "valid_series": 6,
        "valid_games": 12,
        "rounds": 288,
        "supplements": 6,
        "sessions": 6,
        "ability_events_joined": casts,
        "casts_gridded": casts,
        "unmatched_supplements": 0,
        "operator_team_rounds": 120,
        "operator_rounds": 108,
    }
    return {
        "manifest": {"is_synthetic_demo": True},
        "index": {
            "is_synthetic_demo": True,
            "counts": counts,
            "bin_cm": 500,
            "teams": teams,
            "maps": maps,
            "tournaments": [{"id": "demo", "name": "Synthetic Invitational", "series": 6}],
        },
        "utility_heatmaps": {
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
            "grids": grids,
            "aim_encoding": "base64 xyz bytes per cell, mean view = (byte - 128) / 127",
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
            "anomalies": anomalies,
        },
        "utility_sides": {
            "columns": ["attack_used", "attack_agent", "attack_casts", "mixed_cells"],
            "mixed_stride": ["attack_rounds", "ax", "ay", "az", "dx", "dy", "dz"],
            "grids": splits,
        },
        "operator_profiles": {
            "windows_s": ["0-20", "20-40", "40+"],
            "eco_below_credits": 15000,
            "buy_definition": "Team Operator inventory increased from round start to freeze end",
            "position_stride": ["cell", "rounds"],
            "sightline_stride": ["cell", "operator_kills", "rounds", "mean_dx_cm", "mean_dy_cm"],
            "profiles": profiles,
            "cards": [],
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEMO)
    out = parser.parse_args().output
    out.mkdir(parents=True, exist_ok=True)
    for name, data in generate().items():
        payload = json.dumps({"schema": 1, **data}, separators=(",", ":"))
        (out / f"{name}.json").write_text(payload + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
