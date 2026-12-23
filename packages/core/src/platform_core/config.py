"""Muhit o'zgaruvchilaridan o'qiladigan sozlamalar. Sirlar faqat shu yerdan olinadi."""

from __future__ import annotations

import base64
import binascii
from functools import lru_cache
from pathlib import Path
from typing import Literal, Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: Literal["dev", "test", "prod"] = "dev"

    database_url: str
    database_owner_url: str = ""
    database_worker_url: str = ""
    redis_url: str = "redis://127.0.0.1:6390/0"

    jwt_secret: SecretStr
    master_key: SecretStr
    staff_bot_token: SecretStr = SecretStr("")
    # Bot nomi (@siz): panelda "Telegram'ni ulash" havolasi t.me/<nom>?start=... uchun.
    staff_bot_username: str = ""

    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30
    refresh_reuse_grace_seconds: int = 10
    # Mini App ochiq turganda initData qayta yangilanmaydi: kun davomida qayta kirish mumkin.
    telegram_auth_max_age_seconds: int = 86400
    # Parol terish: qulf (hisob + IP) juftligiga qo'yiladi — hujumchi o'z IP'sidan egani
    # bloklay olmaydi. Hisob bo'yicha umumiy chegara ancha yuqori va qisqa kutish bilan; u
    # hisob ilgari muvaffaqiyatli kirgan (ishonchli) IP'larga qo'llanmaydi.
    login_max_failures: int = 5
    login_failure_window_minutes: int = 15
    login_account_max_failures: int = 50
    login_account_backoff_seconds: int = 60
    login_trusted_ip_days: int = 30
    auth_rate_limit_per_minute: int = 20
    # Sayt formalari: bitta kompaniyaga soatiga eng ko'p so'rov (ko'p IP'dan spam bazani va
    # menejerlar vazifalarini to'ldirib yubormasin). IP bo'yicha daqiqalik chegara alohida.
    public_leads_per_tenant_hour: int = 300
    # Sessiyani yangilash (refresh) — alohida, kengroq: ofisda hamma bitta IP ortida, har sahifa
    # yangilanishi va har 15 daqiqa refresh qiladi. Har biri amaldagi tokenni talab qiladi.
    refresh_rate_limit_per_minute: int = 300

    # 2FA yoqish: joriy parol yoki shuncha daqiqa ichida ochilgan sessiya talab qilinadi;
    # yaratilgan, lekin tasdiqlanmagan sir shu muddatdan keyin yaroqsiz.
    mfa_fresh_login_minutes: int = 10
    mfa_pending_ttl_minutes: int = 15

    # Ommaviy o'qish (CLAUDE.md 4.2, 4.4): ro'yxat endpointlari orqali bir xodim oynada
    # o'qigan qatorlar. `alert` → audit + egaga xabar; `block` → 429 (egasidan boshqa).
    list_max_page_size: int = 200
    bulk_read_window_seconds: int = 3600
    bulk_read_alert_rows: int = 3000
    bulk_read_block_rows: int = 15000
    # Tunda (tenant vaqt zonasida) pastroq chegara bilan ogohlantirish.
    bulk_read_night_alert_rows: int = 800
    night_start_hour: int = 22
    night_end_hour: int = 6

    # AI (LLM) xarajati: daqiqalik limitlar va tenant uchun kunlik byudjet (0 — cheklanmagan).
    ai_rate_limit_per_user_per_minute: int = 10
    ai_rate_limit_per_tenant_per_minute: int = 30
    ai_daily_calls_per_tenant: int = 2000
    ai_daily_tokens_per_tenant: int = 2_000_000

    # Sentry (ixtiyoriy): `sentry_sdk` o'rnatilgan va DSN berilgan bo'lsa yoqiladi.
    sentry_dsn: SecretStr = SecretStr("")
    sentry_traces_sample_rate: float = 0.0

    cors_origins: list[str] = []
    # Refresh/logout (cookie) qabul qilinadigan boshqa domenlar. Production'da panel va Mini App
    # API'ni o'z domeni orqali chaqiradi — odatda bo'sh qoladi. Ommaviy saytni bu yerga QO'SHMANG.
    auth_origins: list[str] = []
    cookie_secure: bool = True
    trusted_proxy_count: int = 0

    # Tashqi manzillar: webhooklar va Telegram Mini App tugmalari uchun.
    public_api_url: str = ""
    tma_url: str = ""
    site_url: str = ""
    # Ommaviy mahsulot rasmlari (CDN yoki ommaviy bucket), masalan https://cdn.example.uz
    media_public_url: str = ""

    # Fayl ombori: `local` (dev/test) yoki `s3` (MinIO / S3, server tomonda shifrlash).
    file_storage: Literal["local", "s3"] = "local"
    file_storage_dir: Path = _REPO_ROOT / "storage"
    s3_endpoint: str = ""
    s3_bucket: str = "platform"
    s3_region: str = "us-east-1"
    s3_access_key: SecretStr = SecretStr("")
    s3_secret_key: SecretStr = SecretStr("")
    # Antivirus (ClamAV clamd): bo'sh bo'lsa tekshiruv o'tkazib yuboriladi (dev).
    clamav_host: str = ""
    clamav_port: int = 3310
    # Platforma LLM kaliti (tenant o'z `llm` ulanishini bermagan bo'lsa).
    llm_api_key: SecretStr = SecretStr("")

    # O'zbekistondagi oraliq server (HTTP proksi): faqat `via_proxy: true` tender manbalari uchun.
    # Bo'sh — hamma portalga to'g'ridan-to'g'ri. SecretStr: manzilda login/parol bo'lishi mumkin.
    tender_proxy_url: SecretStr = SecretStr("")

    # PDF shrifti (kirill + lotin). Bo'sh bo'lsa tizimdagi DejaVu / Arial qidiriladi.
    pdf_font: str = ""
    pdf_font_bold: str = ""

    templates_dir: Path = _REPO_ROOT / "templates"
    seed_demo_password: SecretStr = SecretStr("")

    def master_key_bytes(self) -> bytes:
        try:
            key = base64.b64decode(self.master_key.get_secret_value(), validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("MASTER_KEY base64 ko'rinishida bo'lishi kerak") from exc
        if len(key) != 32:
            raise ValueError("MASTER_KEY 32 bayt bo'lishi kerak")
        return key

    @model_validator(mode="after")
    def _check_secrets(self) -> Self:
        key = self.master_key_bytes()
        jwt_secret = self.jwt_secret.get_secret_value()
        if len(jwt_secret) < 32:
            raise ValueError("JWT_SECRET kamida 32 belgi bo'lishi kerak")
        if self.env == "prod":
            if jwt_secret.startswith("dev-") or key == bytes(32):
                raise ValueError("Prod muhitda dev sirlar ishlatilmaydi")
            if not self.cookie_secure:
                raise ValueError("Prod muhitda COOKIE_SECURE=true bo'lishi shart")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
