"""The only distributable scouting files are the generator's exact output."""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_demo_reproduces_without_inputs(tmp_path):
    script = ROOT / "scripts/generate_synthetic_demo.py"
    subprocess.run([sys.executable, "-I", str(script), "--output", str(tmp_path)], check=True)
    demo = ROOT / "web/public/demo"
    expected = {p.name: p.read_bytes() for p in tmp_path.iterdir()}
    assert {p.name: p.read_bytes() for p in demo.iterdir()} == expected
    assert sum(map(len, expected.values())) < 150_000
    assert json.loads(expected["manifest.json"])["is_synthetic_demo"] is True
    assert json.loads(expected["index.json"])["is_synthetic_demo"] is True


def test_demo_comparisons_match_actual_cells():
    utility = json.loads((ROOT / "web/public/demo/utility_heatmaps.json").read_text())
    for team, arena, _, agent, ability, cell, hits, total, peers, pool in utility["anomalies"]:
        comparison = {}
        for other, m, a, b, _, rounds, flat, _ in utility["grids"]:
            if (m, a, b) == (arena, agent, ability):
                counts = dict(zip(flat[::3], flat[2::3]))
                comparison[other] = counts.get(cell, 0), rounds
        assert comparison.pop(team) == (hits, total)
        assert tuple(map(sum, zip(*comparison.values()))) == (peers, pool)
