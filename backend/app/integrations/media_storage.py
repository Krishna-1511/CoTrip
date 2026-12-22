from __future__ import annotations

from pathlib import Path
from typing import Protocol

from app.core.config import BACKEND_DIR, get_settings


class MediaStorage(Protocol):
    def is_configured(self) -> bool: ...

    def path_for_key(self, storage_key: str) -> Path: ...

    def ensure_parent(self, storage_key: str) -> Path: ...

    def delete(self, storage_key: str) -> None: ...


class LocalFilesystemStorage:
    """Local persistent-volume adapter; cloud storage can implement the same boundary."""

    def is_configured(self) -> bool:
        return bool(get_settings().trip_media_storage_path.strip())

    def _root(self) -> Path:
        raw_path = get_settings().trip_media_storage_path.strip()
        if not raw_path:
            raise RuntimeError("TRIP_MEDIA_STORAGE_PATH is not configured")
        root = Path(raw_path).expanduser()
        if not root.is_absolute():
            root = BACKEND_DIR / root
        return root.resolve()

    def path_for_key(self, storage_key: str) -> Path:
        root = self._root()
        target = (root / storage_key).resolve()
        if target == root or root not in target.parents:
            raise ValueError("Invalid media storage key")
        return target

    def ensure_parent(self, storage_key: str) -> Path:
        target = self.path_for_key(storage_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        return target

    def delete(self, storage_key: str) -> None:
        path = self.path_for_key(storage_key)
        if path.exists():
            path.unlink()


media_storage: MediaStorage = LocalFilesystemStorage()
