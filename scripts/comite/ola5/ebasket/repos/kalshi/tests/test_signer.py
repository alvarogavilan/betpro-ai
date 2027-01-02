import base64

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, rsa

from ebball.collector.kalshi_client import Signer


def _pem(key) -> str:
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                             serialization.NoEncryption()).decode()


def _b64der(key) -> str:
    der = key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption())
    return base64.b64encode(der).decode()


def test_inline_bare_base64_ed25519():
    s = Signer.from_env({"KALSHI_KEY_ID": "k", "KALSHI_PRIVATE_KEY": _b64der(ed25519.Ed25519PrivateKey.generate())})
    assert s is not None
    assert s.headers("GET", "/trade-api/v2/portfolio/balance")["KALSHI-ACCESS-KEY"] == "k"


def test_inline_pem_with_escaped_newlines_rsa():
    pem = _pem(rsa.generate_private_key(public_exponent=65537, key_size=2048)).replace("\n", "\\n")
    s = Signer.from_env({"KALSHI_API_KEY_ID": "k", "KALSHI_PRIVATE_KEY": f'"{pem}"'})
    assert s is not None
    assert s.headers("GET", "/x?y=1")["KALSHI-ACCESS-SIGNATURE"]


def test_key_pasted_into_path_var():
    s = Signer.from_env({"KALSHI_KEY_ID": "k", "KALSHI_PRIVATE_KEY_PATH": _b64der(ed25519.Ed25519PrivateKey.generate())})
    assert s is not None


def test_path_to_file(tmp_path):
    p = tmp_path / "k.pem"
    p.write_text(_pem(ed25519.Ed25519PrivateKey.generate()))
    assert Signer.from_env({"KALSHI_KEY_ID": "k", "KALSHI_PRIVATE_KEY_PATH": str(p)}) is not None


def test_missing_or_garbage_returns_none():
    assert Signer.from_env({"KALSHI_KEY_ID": "k"}) is None
    assert Signer.from_env({"KALSHI_PRIVATE_KEY": "abc"}) is None
    assert Signer.from_env({"KALSHI_KEY_ID": "k", "KALSHI_PRIVATE_KEY": "not a key!!"}) is None
