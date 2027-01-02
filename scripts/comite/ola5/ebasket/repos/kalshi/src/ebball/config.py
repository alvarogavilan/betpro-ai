"""Configuration: config/settings.yaml deep-merged with config/signal.yaml.

settings.yaml   paths, data collection, analysis settings (template: settings.example.yaml)
signal.yaml     the exact model and rule parameters, gitignored (template with placeholders: signal.example.yaml)

Two path roots; every path-valued setting is written with one of them:
  {data_root}   the running collector's data: raw game files, clock files, the live paper log. READ-ONLY here.
  {work_dir}    everything this repo writes: caches, its own collector and paper-trader output, logs.
load_config refuses any configuration whose write paths fall inside data_root, and assert_writable guards the
analysis scripts' outputs the same way.
"""

from __future__ import annotations

import copy
import os
from pathlib import Path

import yaml

from ebball.util import ROOT

# every setting this package writes to
WRITE_KEYS = [("logger", "out_dir"), ("logger", "log_dir"), ("clock_ocr", "out_dir"), ("clock_ocr", "heartbeat_dir"),
              ("clock_ocr", "log_dir"), ("clock_ocr", "join", "meta_cache"), ("pricing_v3", "cache_dir"),
              ("paper", "out_dir")]


class ReadOnlySourceError(ValueError):
    """A write path points into data_root."""


def _merge(a: dict, b: dict) -> dict:
    out = copy.deepcopy(a)
    for k, v in (b or {}).items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def _subst(x, subs: dict[str, str]):
    if isinstance(x, dict):
        return {k: _subst(v, subs) for k, v in x.items()}
    if isinstance(x, list):
        return [_subst(v, subs) for v in x]
    if isinstance(x, str) and "{" in x:
        for k, v in subs.items():
            x = x.replace("{" + k + "}", v)
    return x


def _norm(p: Path | str) -> str:
    return os.path.normcase(os.path.abspath(str(p)))


def is_inside(path: Path | str, root: Path | str) -> bool:
    p, r = _norm(path), _norm(root)
    return p == r or p.startswith(r.rstrip("\\/") + os.sep)


def assert_writable(path: Path | str, cfg: dict) -> Path:
    """Return path if it is outside data_root, else raise ReadOnlySourceError."""
    root = cfg["paths"]["data_root"]
    if is_inside(ROOT / path, root):
        raise ReadOnlySourceError(f"refusing to write inside data_root ({root}): {path}")
    return Path(ROOT / path)


def _get(cfg: dict, keys: tuple[str, ...]):
    for k in keys:
        if not isinstance(cfg, dict) or k not in cfg:
            return None
        cfg = cfg[k]
    return cfg


def load_config(path: Path | None = None, require_signal: bool = False) -> dict:
    """Load settings (+ signal parameters), fill in {data_root} / {work_dir}, check every write path.

    Without config/settings.yaml the example file is used (tests, the dashboard on committed results).
    Without config/signal.yaml the placeholders from signal.example.yaml are merged, unless require_signal."""
    cdir = ROOT / "config"
    sp = Path(path) if path else cdir / "settings.yaml"
    if not sp.exists() and path is None:
        sp = cdir / "settings.example.yaml"
    cfg = yaml.safe_load(sp.read_text(encoding="utf-8"))
    sig = sp.with_name("signal.yaml")
    if not sig.exists():
        if require_signal:
            raise FileNotFoundError(f"{sig} is missing: copy config/signal.example.yaml and fill in the values")
        sig = cdir / "signal.example.yaml"
    cfg = _merge(cfg, yaml.safe_load(sig.read_text(encoding="utf-8")) or {})
    paths = cfg["paths"]
    data_root = Path(paths["data_root"])
    work_dir = ROOT / paths["work_dir"]
    if is_inside(work_dir, data_root):
        raise ReadOnlySourceError(f"work_dir {work_dir} is inside data_root {data_root}")
    cfg = _subst(cfg, {"data_root": data_root.as_posix(), "work_dir": work_dir.as_posix()})
    cfg["paths"]["data_root"], cfg["paths"]["work_dir"] = data_root.as_posix(), work_dir.as_posix()
    for keys in WRITE_KEYS:
        p = _get(cfg, keys)
        if p is not None and is_inside(ROOT / p, data_root):
            raise ReadOnlySourceError(f"{'.'.join(keys)} = {p} is inside data_root {data_root}")
    return cfg
