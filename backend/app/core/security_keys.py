from base64 import urlsafe_b64encode
from functools import lru_cache

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

_DERIVATION_SALT = b"blog-security-key-derivation-v1"


@lru_cache(maxsize=128)
def derive_security_key(master_secret: str, purpose: str) -> str:
    if not master_secret:
        raise ValueError("master secret must not be empty")
    if not purpose:
        raise ValueError("security key purpose must not be empty")

    derived = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=_DERIVATION_SALT,
        info=f"blog:{purpose}:v1".encode(),
    ).derive(master_secret.encode("utf-8"))
    return urlsafe_b64encode(derived).decode("ascii").rstrip("=")
