"""In-sample / out-of-sample splits, all by game and in time order.

Games are sorted by scheduled start before splitting. A game is never split across sets, so the rows of one game
(which are strongly correlated) never sit on both sides.

  contiguous_folds   k contiguous date blocks (sizes differ by at most one game)
  cv_splits          each block is the test set once; the model is fitted on the other k - 1 blocks
  walk_forward       each block from the second on is predicted by a model fitted on EARLIER blocks only
"""

from __future__ import annotations

from collections.abc import Callable, Iterator, Sequence
from typing import TypeVar

T = TypeVar("T")


def by_start(games: Sequence[T], key: Callable[[T], str] = lambda g: g["start_date"]) -> list[T]:
    return sorted(games, key=key)


def contiguous_folds(items: Sequence[T], k: int) -> list[list[T]]:
    n = len(items)
    if not 1 <= k <= max(1, n):
        raise ValueError(f"need 1 <= k <= {n}, got {k}")
    return [list(items[i * n // k:(i + 1) * n // k]) for i in range(k)]


def cv_splits(items: Sequence[T], k: int) -> Iterator[tuple[int, list[T], list[T]]]:
    """(fold, train, test) for each of the k folds."""
    folds = contiguous_folds(items, k)
    for i, test in enumerate(folds):
        yield i, [x for j, f in enumerate(folds) if j != i for x in f], test


def walk_forward(items: Sequence[T], k: int) -> Iterator[tuple[int, list[T], list[T]]]:
    """(fold, train = all earlier folds, test) for folds 1..k-1."""
    folds = contiguous_folds(items, k)
    for i in range(1, k):
        yield i, [x for f in folds[:i] for x in f], folds[i]
