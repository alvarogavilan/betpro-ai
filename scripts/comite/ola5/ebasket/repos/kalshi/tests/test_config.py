"""The original data is read-only: no configuration may write inside data_root."""
import pytest
import yaml

from ebball.config import ReadOnlySourceError, assert_writable, is_inside, load_config
from ebball.util import ROOT


def _write(tmp_path, data_root, **override):
    cfg = yaml.safe_load((ROOT / "config" / "settings.example.yaml").read_text(encoding="utf-8"))
    cfg["paths"]["data_root"] = str(data_root)
    for dotted, v in override.items():
        d = cfg
        *head, last = dotted.split("__")
        for k in head:
            d = d[k]
        d[last] = v
    p = tmp_path / "settings.yaml"
    p.write_text(yaml.safe_dump(cfg), encoding="utf-8")
    return p


def test_example_config_loads_with_placeholders(tmp_path):
    cfg = load_config(_write(tmp_path, tmp_path / "src"))
    assert cfg["analysis"]["raw_dir"].endswith("/src/raw")
    assert cfg["pricing_v3"]["cache_dir"].startswith(cfg["paths"]["work_dir"])
    assert cfg["paper"]["model"] == {"sigma": None, "beta": None, "c": None}    # signal.example.yaml placeholders


@pytest.mark.parametrize("key", ["logger__out_dir", "pricing_v3__cache_dir", "paper__out_dir", "clock_ocr__out_dir",
                                 "clock_ocr__join__meta_cache"])
def test_write_path_inside_data_root_is_refused(tmp_path, key):
    with pytest.raises(ReadOnlySourceError):
        load_config(_write(tmp_path, tmp_path / "src", **{key: "{data_root}/anything"}))


def test_work_dir_inside_data_root_is_refused(tmp_path):
    with pytest.raises(ReadOnlySourceError):
        load_config(_write(tmp_path, ROOT / "data", paths__work_dir="data/sub"))


def test_assert_writable(tmp_path):
    cfg = load_config(_write(tmp_path, tmp_path / "src"))
    assert assert_writable(tmp_path / "out" / "x.json", cfg)
    with pytest.raises(ReadOnlySourceError):
        assert_writable(tmp_path / "src" / "raw" / "x.json", cfg)


def test_is_inside():
    assert is_inside("E:/a/b/c", "E:/a/b") and is_inside("E:/a/b", "E:/a/b")
    assert not is_inside("E:/a/bc", "E:/a/b")


def test_require_signal(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_config(_write(tmp_path, tmp_path / "src"), require_signal=True)
