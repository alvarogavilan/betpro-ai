from ebball.data.games import Game
from ebball.paper.live_clock import FileTail
from ebball.paper.trader import Ledger, settle_record


def test_file_tail_waits_for_complete_lines(tmp_path):
    p = tmp_path / "f.jsonl"
    t = FileTail(p)
    assert t.read() == []                          # no file yet
    p.write_bytes(b'{"a":1}\n{"b":')
    assert t.read() == ['{"a":1}']                 # partial second line held back
    with open(p, "ab") as f:
        f.write(b'2}\n')
    assert t.read() == ['{"b":2}']
    assert t.read() == []


def _entry(**kw):
    e = {"kind": "entry", "rule": "main", "event": "KXEBASKETBALLGAME-X", "side": "home", "team": "H", "t": 1000,
         "px": 0.70, "fee": 0.015, "n": 10, "home": "H", "away": "A"}
    return {**e, **kw}


def test_ledger_survives_restart(tmp_path):
    p = tmp_path / "trades.jsonl"
    L = Ledger(p)
    L.write(_entry())
    L.write(_entry(rule="no_guard"))
    L.write({"kind": "settle", "rule": "no_guard", "event": "KXEBASKETBALLGAME-X", "t": 2000, "pnl": 0.285})
    L2 = Ledger(p)
    assert ("main", "KXEBASKETBALLGAME-X") in L2.entries
    assert [e["rule"] for e in L2.open_entries()] == ["main"]


def test_settle_on_final_score():
    g = Game(path=None, scores=[{"t_recv": 1, "home": 60, "away": 55}], t_end=5)
    r = settle_record(_entry(), g, 9)
    assert r["win"] == 1 and abs(r["pnl"] - (1 - 0.70 - 0.015)) < 1e-9 and r["pnl_usd"] == 2.85
    r = settle_record(_entry(side="away", px=0.32), g, 9)
    assert r["win"] == 0 and r["pnl_usd"] == -3.35
    assert settle_record(_entry(), Game(path=None, scores=g.scores), 9) is None     # no final yet


