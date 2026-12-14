"""Fayllar (CLAUDE.md 2, 4.1, 4.5): S3-mos ombor (MinIO), `tenants/{tenant_id}/...` prefiksi,
yuklab olish faqat vaqtli imzolangan havola orqali, turi va hajmi tekshiriladi, antivirus
(ClamAV, sozlansa) — yuqtirilgan fayl saqlanmaydi.

Ombor: `FILE_STORAGE=s3` (MinIO/S3, server tomonda shifrlash) yoki `local` (dev va testlar).
Mahsulot rasmlari kabi ommaviy fayllar `tenants/{id}/public/...` ostida (CDN orqali).
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import mimetypes
import secrets as pysecrets
import socket
import struct
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.config import get_settings
from platform_core.errors import NotFound, ValidationFailed
from platform_core.models.ai import StoredFile
from platform_core.rbac import Principal
from platform_core.services import audit

MAX_BYTES = 15 * 1024 * 1024
# Tur sehrli baytlar bo'yicha tekshiriladi (kengaytmaga ishonilmaydi).
_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/webp": (b"RIFF",),
    "application/pdf": (b"%PDF-",),
    "audio/ogg": (b"OggS",),
    "audio/mpeg": (b"ID3", b"\xff\xfb"),
    "video/mp4": (b"\x00\x00\x00",),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": (b"PK\x03\x04",),
}
_PURPOSES = {
    "visit_photo",
    "product_photo",
    "document",
    "call_recording",
    "contract",
    "attachment",
    "avatar",
}


def sniff(content: bytes) -> str | None:
    for mime, signatures in _SIGNATURES.items():
        if any(content.startswith(sig) for sig in signatures):
            if mime == "image/webp" and content[8:12] != b"WEBP":
                continue
            if mime == "video/mp4" and content[4:8] != b"ftyp":
                continue
            return mime
    return None


class VirusFound(Exception):
    pass


def _clamd_scan(host: str, port: int, content: bytes) -> str | None:
    """ClamAV `INSTREAM`: None — toza, aks holda virus nomi."""
    with socket.create_connection((host, port), timeout=30) as sock:
        sock.sendall(b"zINSTREAM\0")
        for start in range(0, len(content), 64 * 1024):
            chunk = content[start : start + 64 * 1024]
            sock.sendall(struct.pack("!L", len(chunk)) + chunk)
        sock.sendall(struct.pack("!L", 0))
        reply = sock.recv(4096).decode(errors="replace").strip("\0 \n")
    if reply.endswith("OK"):
        return None
    return reply.rsplit(":", 1)[-1].replace("FOUND", "").strip() or "unknown"


async def scan(content: bytes) -> None:
    settings = get_settings()
    if not settings.clamav_host:
        return
    found = await asyncio.to_thread(
        _clamd_scan, settings.clamav_host, settings.clamav_port, content
    )
    if found:
        raise VirusFound(found)


class Storage:
    async def put(
        self, key: str, content: bytes, mime: str
    ) -> None:  # pragma: no cover - interfeys
        raise NotImplementedError

    async def get(self, key: str) -> bytes:  # pragma: no cover
        raise NotImplementedError


class LocalStorage(Storage):
    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if self.root.resolve() not in path.parents:
            raise ValidationFailed("files.bad_key")
        return path

    async def put(self, key: str, content: bytes, mime: str) -> None:
        path = self._path(key)
        await asyncio.to_thread(path.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(path.write_bytes, content)

    async def get(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise NotFound()
        return await asyncio.to_thread(path.read_bytes)


class S3Storage(Storage):
    """MinIO / S3: server tomonda shifrlash (SSE-S3), kalitlar `tenants/{id}/...`."""

    def __init__(self) -> None:
        import boto3

        settings = get_settings()
        self.bucket = settings.s3_bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint or None,
            aws_access_key_id=settings.s3_access_key.get_secret_value() or None,
            aws_secret_access_key=settings.s3_secret_key.get_secret_value() or None,
            region_name=settings.s3_region,
        )

    async def put(self, key: str, content: bytes, mime: str) -> None:
        await asyncio.to_thread(
            self.client.put_object,
            Bucket=self.bucket,
            Key=key,
            Body=content,
            ContentType=mime,
            ServerSideEncryption="AES256",
        )

    async def get(self, key: str) -> bytes:
        response = await asyncio.to_thread(self.client.get_object, Bucket=self.bucket, Key=key)
        return bytes(response["Body"].read())


_storage: Storage | None = None


def storage() -> Storage:
    global _storage
    if _storage is None:
        settings = get_settings()
        _storage = (
            S3Storage()
            if settings.file_storage == "s3"
            else LocalStorage(settings.file_storage_dir)
        )
    return _storage


async def upload(
    session: AsyncSession,
    principal: Principal,
    *,
    filename: str,
    content: bytes,
    purpose: str,
    public: bool = False,
) -> StoredFile:
    if purpose not in _PURPOSES:
        raise ValidationFailed("files.bad_purpose")
    if not content or len(content) > MAX_BYTES:
        raise ValidationFailed("files.too_large", details={"max_mb": MAX_BYTES // 1024 // 1024})
    mime = sniff(content)
    if mime is None:
        raise ValidationFailed("files.unsupported_type")
    try:
        await scan(content)
    except VirusFound as exc:
        await audit.record(
            session,
            tenant_id=principal.tenant_id,
            actor=principal,
            action="file.virus_blocked",
            object_type="file",
            new={"filename": filename[:100], "virus": str(exc)[:100]},
        )
        raise ValidationFailed("files.infected") from exc
    extension = mimetypes.guess_extension(mime) or ""
    folder = "public" if public else purpose
    key = f"tenants/{principal.tenant_id}/{folder}/{pysecrets.token_hex(16)}{extension}"
    await storage().put(key, content, mime)
    item = StoredFile(
        tenant_id=principal.tenant_id,
        key=key,
        filename=filename[:200],
        mime=mime,
        size=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        purpose=purpose,
        public=public,
        created_by=principal.membership_id,
    )
    session.add(item)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="file.uploaded",
        object_type="file",
        object_id=item.id,
        new={"purpose": purpose, "mime": mime, "size": len(content)},
    )
    return item


def _sign(key: str, expires: int) -> str:
    secret = get_settings().jwt_secret.get_secret_value().encode()
    return hmac.new(secret, f"file:{key}:{expires}".encode(), hashlib.sha256).hexdigest()


def signed_url(item: StoredFile, *, ttl_seconds: int = 600, relative: bool = False) -> str:
    """Vaqtli imzolangan havola (standart 10 daqiqa).

    `relative` — domensiz (`/api/v1/...`): ilova qaysi domenda ochilgan bo'lsa, o'sha orqali
    (panel va Mini App `/api` ni o'zi uzatadi); ilova ichida ko'rsatiladigan rasmlar uchun.
    """
    expires = int(time.time()) + ttl_seconds
    base = "" if relative else get_settings().public_api_url.rstrip("/")
    query = urlencode({"key": item.key, "expires": expires, "sig": _sign(item.key, expires)})
    return f"{base}/api/v1/files-download?{query}"


def verify_signature(key: str, expires: int, signature: str) -> bool:
    if expires < int(time.time()):
        return False
    return hmac.compare_digest(_sign(key, expires), signature)


def tenant_of_key(key: str) -> UUID:
    parts = key.split("/")
    if len(parts) < 3 or parts[0] != "tenants":
        raise NotFound()
    try:
        return UUID(parts[1])
    except ValueError as exc:
        raise NotFound() from exc


def file_out(item: StoredFile) -> dict[str, Any]:
    return {
        "id": item.id,
        "key": item.key,
        "filename": item.filename,
        "mime": item.mime,
        "size": item.size,
        "purpose": item.purpose,
        "public": item.public,
        "url": signed_url(item),
        "created_at": item.created_at,
    }
