from ebball.model.guard import MoveGuard


def _feed(g, pts):
    for t, mid, p in pts:
        g.update(t, mid, None if mid is None else mid + 0.01, None if mid is None else 1 - mid + 0.01, p)


def test_blocks_market_drop_the_model_did_not_see():
    g = MoveGuard(window_s=3, threshold=0.03)
    # market drops home 85 -> 72 in 3 s, model (old score) stays at 84
    _feed(g, [(0, 0.85, 0.84), (1000, 0.84, 0.84), (2000, 0.75, 0.84), (3000, 0.72, 0.84)])
    assert abs(g.unexplained(3000, "home") - (-0.13)) < 1e-9
    assert g.blocked(3000, "home")
    assert not g.blocked(3000, "away")             # the move is toward away


def test_move_explained_by_model_is_not_blocked():
    g = MoveGuard(window_s=3, threshold=0.03)
    # feed shows the basket: model drops with the market
    _feed(g, [(0, 0.85, 0.84), (1000, 0.80, 0.80), (2000, 0.73, 0.73), (3000, 0.72, 0.72)])
    assert abs(g.unexplained(3000, "home") - (-0.01)) < 1e-9
    assert not g.blocked(3000, "home")


def test_reopens_after_feed_catches_up():
    g = MoveGuard(window_s=3, threshold=0.03)
    _feed(g, [(0, 0.85, 0.84), (1000, 0.72, 0.84), (2000, 0.72, 0.84), (3000, 0.72, 0.72)])
    assert not g.blocked(3000, "home")             # model caught up at 3 s
    _feed(g, [(4000, 0.72, 0.72)])
    assert not g.blocked(4000, "home")


def test_falls_back_to_ask_and_none_when_unmeasurable():
    g = MoveGuard(window_s=2, threshold=0.03)
    g.update(0, None, 0.80, 0.25, 0.80)            # one-sided: no mid
    g.update(1000, None, 0.78, 0.27, 0.80)
    g.update(2000, None, 0.74, 0.30, 0.80)
    assert abs(g.unexplained(2000, "home") - (-0.06)) < 1e-9
    assert g.blocked(2000, "home")
    h = MoveGuard(window_s=2, threshold=0.03)
    h.update(0, None, None, None, 0.8)
    h.update(2000, 0.7, 0.71, 0.31, 0.8)
    assert h.unexplained(2000, "home") is None and not h.blocked(2000, "home")
    k = MoveGuard(window_s=2, threshold=0.03)       # no update near t - window (gap)
    k.update(0, 0.8, 0.81, 0.21, 0.8)
    k.update(9000, 0.7, 0.71, 0.31, 0.8)
    assert k.unexplained(9000, "home") is None
