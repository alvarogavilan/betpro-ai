"""In-sample / out-of-sample splits: by game, in time order, no leakage."""
import pytest

from ebball.backtest.splits import by_start, contiguous_folds, cv_splits, walk_forward

GAMES = [{"event": f"G{i:03d}", "start_date": f"2026-11-{1 + i // 40:02d}T{(i % 40) // 2:02d}:{30 * (i % 2):02d}:00Z"}
         for i in range(689)]


def test_folds_are_contiguous_complete_and_balanced():
    folds = contiguous_folds(GAMES, 10)
    assert [g for f in folds for g in f] == GAMES                     # every game once, order kept
    assert max(map(len, folds)) - min(map(len, folds)) <= 1


def test_cv_test_block_never_in_training():
    seen = []
    for i, train, test in cv_splits(GAMES, 10):
        ids = {g["event"] for g in train}
        assert not ids & {g["event"] for g in test}
        assert len(train) + len(test) == len(GAMES)
        seen += test
    assert sorted(g["event"] for g in seen) == sorted(g["event"] for g in GAMES)   # each game predicted once


def test_walk_forward_trains_only_on_the_past():
    n = 0
    for i, train, test in walk_forward(by_start(GAMES), 10):
        assert max(g["start_date"] for g in train) <= min(g["start_date"] for g in test)
        n += len(test)
    assert n == len(GAMES) - len(contiguous_folds(GAMES, 10)[0])     # the first block has nothing before it


def test_by_start_sorts_by_scheduled_start():
    shuffled = GAMES[::-1]
    assert by_start(shuffled) == sorted(GAMES, key=lambda g: g["start_date"])


def test_bad_k():
    with pytest.raises(ValueError):
        contiguous_folds(GAMES[:3], 5)
