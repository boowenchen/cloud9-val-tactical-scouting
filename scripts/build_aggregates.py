"""Run the local GRID replay from the project root, including its optional --limit."""

import runpy
from pathlib import Path

if __name__ == "__main__":
    runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "etl/build_val_scouting.py"), run_name="__main__"
    )
