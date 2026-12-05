"""Ixtiyoriy Sentry (CLAUDE.md 2: kuzatuv). Yangi bog'liqlik qo'shilmaydi.

`sentry_sdk` o'rnatilgan va `SENTRY_DSN` berilgan bo'lsa yoqiladi, aks holda hech narsa
qilmaydi. Sentry o'z serverimizda turadi (CLAUDE.md 16), baribir shaxsiy ma'lumot yuborilmaydi:
`send_default_pii=False`, so'rov tanasi/cookie/sarlavhalar olib tashlanadi, matndagi telefon
va email maskalanadi, maxfiy kalitli qiymatlar `mask_mapping` orqali yashiriladi.
"""

from __future__ import annotations

import importlib
import logging
import re
from collections.abc import Mapping
from typing import Any

from platform_core.config import get_settings
from platform_core.security.masking import MASK, mask_email, mask_mapping, mask_phone

logger = logging.getLogger(__name__)

_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# "+998 90 123-45-67" yoki ajratilmagan 9–15 raqam (sana/vaqt satrlari tegilmaydi).
_PHONE_RE = re.compile(r"\+\d[\d\s()-]{7,}\d|(?<!\w)\d{9,15}(?!\w)")
_DROP_REQUEST_KEYS = ("data", "cookies", "headers", "query_string", "env")


def scrub_text(text: str) -> str:
    """Erkin matndagi email va telefonlarni maskalaydi."""
    text = _EMAIL_RE.sub(lambda m: mask_email(m.group(0)), text)
    return _PHONE_RE.sub(lambda m: mask_phone(re.sub(r"[\s()-]", "", m.group(0))), text)


def _scrub(value: Any) -> Any:
    if isinstance(value, str):
        return scrub_text(value)
    if isinstance(value, Mapping):
        return {k: _scrub(v) for k, v in mask_mapping(value).items()}
    if isinstance(value, list | tuple):
        return [_scrub(v) for v in value]
    return value


def before_send(event: dict[str, Any], _hint: Any = None) -> dict[str, Any]:
    """Sentry'ga ketishdan oldin: shaxsiy ma'lumot va sirlarni olib tashlaydi."""
    request = event.get("request")
    if isinstance(request, dict):
        for key in _DROP_REQUEST_KEYS:
            request.pop(key, None)
        if isinstance(request.get("url"), str):
            request["url"] = request["url"].split("?", 1)[0]
    user = event.get("user")
    if isinstance(user, dict):
        # Faqat ichki ID qoladi (ism, email, IP yuborilmaydi).
        event["user"] = {"id": user["id"]} if "id" in user else {}
    for key in ("message", "logentry", "extra", "contexts", "breadcrumbs", "exception", "tags"):
        if key in event:
            event[key] = _scrub(event[key])
    return event


def _scrub_frame_vars(event: dict[str, Any]) -> None:
    for exc in (event.get("exception") or {}).get("values", []) or []:
        for frame in (exc.get("stacktrace") or {}).get("frames", []) or []:
            if "vars" in frame:
                frame["vars"] = {k: MASK for k in frame["vars"]}


def _before_send(event: dict[str, Any], hint: Any) -> dict[str, Any]:
    _scrub_frame_vars(event)
    return before_send(event, hint)


def init_sentry(component: str) -> bool:
    """Sentry'ni yoqadi. Yoqilgan bo'lsa True; SDK yoki DSN bo'lmasa — jim no-op (False)."""
    settings = get_settings()
    dsn = settings.sentry_dsn.get_secret_value()
    if not dsn:
        return False
    try:
        sentry_sdk = importlib.import_module("sentry_sdk")
    except ImportError:
        logger.warning("SENTRY_DSN berilgan, lekin sentry_sdk o'rnatilmagan — o'chiq")
        return False
    sentry_sdk.init(
        dsn=dsn,
        environment=settings.env,
        server_name=component,
        send_default_pii=False,
        include_local_variables=False,
        max_request_body_size="never",
        traces_sample_rate=settings.sentry_traces_sample_rate,
        before_send=_before_send,
        before_send_transaction=_before_send,
    )
    return True
