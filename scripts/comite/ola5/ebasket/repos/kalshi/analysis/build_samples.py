"""Build the backtest sample cache from the raw game and clock files (read-only) into pricing_v3.cache_dir.

Slow the first time (every game's full order book is replayed); later runs only add new or grown games.
--low-priority runs it in Windows background mode (lower CPU and disk priority) next to a live collector.

Usage: python -m analysis.build_samples [--rebuild] [--low-priority]
"""

from __future__ import annotations

import argparse
import ctypes
import os
import time
from pathlib import Path

from ebball.backtest.samples import build_cache
from ebball.util import ROOT, load_config


def background_priority() -> bool:
    """Below-normal priority class (inherited by the worker processes) plus background mode (CPU, disk)."""
    if os.name != "nt":
        return False
    k = ctypes.windll.kernel32
    k.GetCurrentProcess.restype = ctypes.c_void_p
    k.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    h = k.GetCurrentProcess()
    ok = bool(k.SetPriorityClass(h, 0x00004000))           # BELOW_NORMAL_PRIORITY_CLASS
    return bool(k.SetPriorityClass(h, 0x00100000)) and ok   # PROCESS_MODE_BACKGROUND_BEGIN


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--rebuild", action="store_true", help="rebuild every game, not only new ones")
    ap.add_argument("--low-priority", action="store_true")
    args = ap.parse_args()
    if args.low_priority:
        background_priority()
    cfg = load_config(require_signal=True)
    t0 = time.time()
    build_cache(cfg, rebuild=args.rebuild)
    n = len(list(Path(ROOT / cfg["pricing_v3"]["cache_dir"]).glob("*.json")))
    print(f"done: {n} cached games in {time.time() - t0:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
