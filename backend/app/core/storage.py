import hashlib
import shutil
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel


class StoredObject(BaseModel):
    object_key: str
    public_url: str | None
    size_bytes: int
    sha256: str


class StorageProvider(Protocol):
    async def save(self, source: Path, object_key: str) -> StoredObject:
        """Persist an object and return storage metadata."""

    async def delete(self, object_key: str) -> None:
        """Delete a previously persisted object when it exists."""


class LocalStorageProvider:
    def __init__(self, root: Path) -> None:
        self.root = root

    async def save(self, source: Path, object_key: str) -> StoredObject:
        target = self.root / object_key
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)

        return StoredObject(
            object_key=object_key,
            public_url=None,
            size_bytes=target.stat().st_size,
            sha256=_sha256_file(target),
        )

    async def delete(self, object_key: str) -> None:
        root = self.root.resolve()
        target = (self.root / object_key).resolve()
        try:
            target.relative_to(root)
        except ValueError:
            return
        target.unlink(missing_ok=True)


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()
