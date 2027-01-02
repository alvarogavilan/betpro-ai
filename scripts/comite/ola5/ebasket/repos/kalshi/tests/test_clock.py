from pathlib import Path

import cv2
import pytest

from ebball.clock.reader import ClockReader, to_seconds
from ebball.util import load_config

SAMPLES = Path(__file__).resolve().parents[1] / "data" / "samples"   # stream screenshots: not distributed


@pytest.fixture(scope="module")
def reader():
    return ClockReader(load_config()["clock_ocr"])


@pytest.mark.parametrize("name,expect", [("kick_clock_4m37.png", "4:37"), ("twitch_clock_4m41.png", "4:41")])
def test_reads_real_frames(reader, name, expect):
    if not (SAMPLES / name).exists():
        pytest.skip("stream screenshots are not in the repo (third-party broadcast frames)")
    frame = cv2.imread(str(SAMPLES / name))
    assert reader.read(frame) == expect
    small = cv2.resize(frame, (1280, 720), interpolation=cv2.INTER_AREA)   # live reader uses 720p
    assert reader.read(small) == expect


def test_to_seconds():
    assert to_seconds("4:37") == 277
    assert to_seconds("0:05") == 5
    assert to_seconds("45.3") == 45.3
    assert to_seconds("4:7") is None and to_seconds("9:75") is None and to_seconds(None) is None
