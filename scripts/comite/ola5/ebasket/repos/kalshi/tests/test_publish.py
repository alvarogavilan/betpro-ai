"""The website snapshot: compact, and nothing but the named fields (no model parameters or per-trade model values)."""
import json

from ebball.paper.publish import build_snapshot, short, single_instance

FORBIDDEN = ("sigma", "beta", "ev_min", "late_g", "guard_window", "guard_threshold", "\"ev\"", "\"u\"", "model")


def _cfg(tmp_path):
    return {"paper": {"primary": "no_guard"}, "dashboard": {"prior_sd_c": 3},
            "publish": {"status": str(tmp_path / "status.json"), "trades": str(tmp_path / "trades.jsonl"),
                        "games_dir": str(tmp_path / "games"), "recent_trades": 5, "chart_window_s": 600, "chart_step_s": 5}}


def test_snapshot_fields_and_no_parameters(tmp_path):
    now = 10_000_000
    status = {"t": now - 1000, "started": 1, "primary": "no_guard", "model": {"sigma": 0.4, "beta": 0.4, "c": 8},
              "ev_min_c": 2, "late_g_s": 100, "rules": {"main": {"guard_window_s": 3, "guard_threshold_c": 3}},
              "games": [{"event": "E9", "home": "New York Knicks (Zach)", "away": "Los Angeles Lakers (Ice)", "state": "live",
                         "h": 50, "a": 48, "q": 4, "g": 80.0, "m": 0.62, "p": 0.66, "late": False,
                         "entries": {"no_guard": {"t": now - 5000, "side": "home", "team": "New York Knicks (Zach)", "px": 0.6,
                                                  "p": 0.7, "ev": 0.08, "u": None}}}]}
    (tmp_path / "status.json").write_text(json.dumps(status), encoding="utf-8")
    rows = []
    for k in range(30):
        ev = f"E{k}"
        rows.append({"kind": "entry", "rule": "no_guard", "event": ev, "t": 1000 * k, "side": "home", "team": "Knicks (Z)",
                     "home": "Knicks (Z)", "away": "Lakers (I)", "px": 0.4, "fee": 0.017, "n": 10, "p": 0.47, "ev": 0.05})
        rows.append({"kind": "settle", "rule": "no_guard", "event": ev, "t": 1000 * k + 500, "win": k % 2,
                     "pnl": (k % 2) - 0.417, "pnl_usd": ((k % 2) - 0.417) * 10, "final_h": 1, "final_a": 0, "px_1s": 0.4})
        rows.append({"kind": "entry", "rule": "main", "event": ev, "t": 1000 * k, "side": "away", "px": 0.6, "fee": 0.017})
    (tmp_path / "trades.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    (tmp_path / "games").mkdir()
    lines = [json.dumps({"kind": "meta", "event": "E9"})] + [
        json.dumps({"t": now - 300_000 + 1000 * i, "q": 4, "g": 300 - i, "h": 50, "a": 48, "m": 0.6, "p": 0.65, "bh": 0.61})
        for i in range(300)]
    (tmp_path / "games" / "E9.jsonl").write_text("\n".join(lines) + "\n{\"t\":", encoding="utf-8")

    s = build_snapshot(_cfg(tmp_path), now)
    text = json.dumps(s)
    assert not [w for w in FORBIDDEN if w in text], [w for w in FORBIDDEN if w in text]
    assert s["v"] == 1 and s["t"] == now and s["rule"] == "no_guard"
    assert s["summary"]["n"] == 30 and len(s["equity_c"]) == 30 and len(s["trades"]) == 5
    assert s["games"][0]["entry"] == {"t": now - 5000, "side": "home", "team": "Knicks (Zach)", "px": 0.6}
    assert s["games"][0]["home"] == "Knicks (Zach)" and s["games"][0]["away"] == "Lakers (Ice)"
    ch = s["charts"]["E9"]
    assert len(ch["t"]) == 60 and ch["t"] == sorted(ch["t"]) and ch["m"][0] == 0.6     # 300 s at one point / 5 s
    assert s["edge_series"]["k"][0] == 10 and len(s["edge_series"]["p"]) == 21
    assert len(text) < 40_000


def test_short_names():
    assert short("Los Angeles Lakers (IceKimi)") == "Lakers (IceKimi)"
    assert short("Golden State Warriors (Rodzilla)") == "Warriors (Rodzilla)"
    assert short(None) == ""


def test_single_instance_lock():
    a = single_instance(47899)
    assert a is not None and single_instance(47899) is None      # a second publisher can't start
    a.close()
    b = single_instance(47899)
    assert b is not None
    b.close()
