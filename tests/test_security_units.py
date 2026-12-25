"""Xavfsizlik yordamchilari: bazasiz, tez testlar."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode
from uuid import uuid4

import pytest

from platform_core import i18n
from platform_core.config import Settings, get_settings
from platform_core.errors import AuthError, ValidationFailed
from platform_core.modules import CORE_MODULES, MODULES, all_permissions, missing_dependencies
from platform_core.rbac import Principal, Scope, merge_grants
from platform_core.security import totp
from platform_core.security.crypto import DecryptionError, decrypt, encrypt
from platform_core.security.masking import MASK, mask_mapping
from platform_core.security.passwords import hash_password, verify_password
from platform_core.security.telegram import sign_init_data, verify_init_data
from platform_core.security.tokens import AccessClaims, create_access_token, decode_access_token
from platform_core.services.accounts import AccountLookup
from platform_core.templates import Template, available_templates, load_template

BOT_TOKEN = "1234567890:TEST-ONLY-NOT-A-REAL-BOT-TOKEN"
SRC = Path(__file__).resolve().parents[1]


def make_init_data(
    telegram_id: int, *, bot_token: str = BOT_TOKEN, auth_date: datetime | None = None
) -> str:
    fields = {
        "auth_date": str(int((auth_date or datetime.now(UTC)).timestamp())),
        "query_id": "AAE-test",
        "user": json.dumps({"id": telegram_id, "first_name": "Sinov", "language_code": "uz"}),
    }
    return urlencode({**fields, "hash": sign_init_data(fields, bot_token)})


# --- Telegram initData ---


def test_telegram_valid_signature_is_accepted() -> None:
    user = verify_init_data(make_init_data(777), BOT_TOKEN, max_age_seconds=3600)
    assert (user.id, user.first_name, user.language_code) == (777, "Sinov", "uz")


def test_telegram_tampered_data_is_rejected() -> None:
    forged = make_init_data(777).replace("777", "778")
    with pytest.raises(AuthError, match="auth.invalid_telegram_data"):
        verify_init_data(forged, BOT_TOKEN, max_age_seconds=3600)


def test_telegram_signature_from_other_bot_is_rejected() -> None:
    with pytest.raises(AuthError, match="auth.invalid_telegram_data"):
        verify_init_data(
            make_init_data(777, bot_token="999:OTHER"), BOT_TOKEN, max_age_seconds=3600
        )


def test_telegram_old_data_is_rejected() -> None:
    old = make_init_data(777, auth_date=datetime.now(UTC) - timedelta(hours=2))
    with pytest.raises(AuthError, match="auth.invalid_telegram_data"):
        verify_init_data(old, BOT_TOKEN, max_age_seconds=3600)


@pytest.mark.parametrize("payload", ["", "hash=abc", "not a query string", "user=%7B%7D&hash="])
def test_telegram_garbage_is_rejected(payload: str) -> None:
    with pytest.raises(AuthError):
        verify_init_data(payload, BOT_TOKEN, max_age_seconds=3600)


def test_telegram_login_disabled_without_bot_token() -> None:
    with pytest.raises(AuthError, match="auth.telegram_not_configured"):
        verify_init_data(make_init_data(777), "", max_age_seconds=3600)


# --- Parol, token, shifrlash, TOTP ---


def test_password_hash_is_argon2id_and_verifies() -> None:
    hashed = hash_password("Uzun-parol-12345")
    assert hashed.startswith("$argon2id$")
    assert verify_password(hashed, "Uzun-parol-12345")
    assert not verify_password(hashed, "boshqa-parol-12345")
    assert not verify_password(None, "Uzun-parol-12345")


def test_short_password_is_rejected() -> None:
    with pytest.raises(ValidationFailed, match="validation.password_weak"):
        hash_password("qisqa")


def test_access_token_roundtrip_and_tampering() -> None:
    claims = AccessClaims(uuid4(), uuid4(), uuid4(), uuid4())
    token, expires_in = create_access_token(claims)
    assert decode_access_token(token) == claims
    assert expires_in == get_settings().access_token_ttl_minutes * 60
    with pytest.raises(AuthError):
        decode_access_token(token[:-2] + ("aa" if not token.endswith("aa") else "bb"))
    with pytest.raises(AuthError):
        decode_access_token("not.a.token")


def test_expired_access_token_is_rejected() -> None:
    claims = AccessClaims(uuid4(), uuid4(), uuid4(), uuid4())
    token, _ = create_access_token(claims, now=datetime.now(UTC) - timedelta(hours=1))
    with pytest.raises(AuthError):
        decode_access_token(token)


def test_envelope_encryption_roundtrip() -> None:
    first, second = encrypt("sir", context="totp:1"), encrypt("sir", context="totp:1")
    assert first != second  # har safar yangi kalit va nonce
    assert "sir" not in first
    assert decrypt(first, context="totp:1") == "sir"


def test_ciphertext_cannot_be_moved_or_modified() -> None:
    token = encrypt("sir", context="totp:1")
    with pytest.raises(DecryptionError):
        decrypt(token, context="totp:2")
    with pytest.raises(DecryptionError):
        decrypt(token[:-4] + "AAAA", context="totp:1")
    with pytest.raises(DecryptionError):
        decrypt("bu-shifr-emas", context="totp:1")


def test_totp_accepts_current_code_only() -> None:
    secret = totp.new_secret()
    assert totp.verify(secret, totp.current_code(secret))
    assert not totp.verify(secret, "000000") or totp.current_code(secret) == "000000"
    assert not totp.verify(secret, "abcdef")
    assert not totp.verify(secret, "12345")


def test_prod_refuses_dev_secrets() -> None:
    base = {"database_url": "postgresql+asyncpg://u:p@h/db", "env": "prod"}
    with pytest.raises(ValueError, match="dev sirlar"):
        Settings(
            **base,  # type: ignore[arg-type]
            jwt_secret="dev-only-jwt-secret-change-me-0123456789abcdef",
            master_key="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        )
    with pytest.raises(ValueError, match="MASTER_KEY"):
        Settings(**base, jwt_secret="x" * 40, master_key="qisqa")  # type: ignore[arg-type]


# --- Maskalash ---


def test_masking_hides_secrets_and_personal_data() -> None:
    masked = mask_mapping(
        {
            "password": "p",
            "refresh_token": "t",
            "totp_secret_enc": "s",
            "cost_price": 12.5,
            "margin": 0.3,
            "phone": "+998901234567",
            "email": "ali@example.test",
            "nested": {"api_key": "k", "name": "Ali"},
            "name": "Ali",
        }
    )
    assert masked["password"] == masked["refresh_token"] == masked["totp_secret_enc"] == MASK
    assert masked["cost_price"] == masked["margin"] == MASK
    assert masked["phone"] == "+998*******67"
    assert masked["email"] == f"a{MASK}@example.test"
    assert masked["nested"] == {"api_key": MASK, "name": "Ali"}
    assert masked["name"] == "Ali"


# --- Shaxs kaliti ---


def test_account_lookup_normalizes_identifiers() -> None:
    assert AccountLookup.email("  Ali@Example.TEST ").key == "email:ali@example.test"
    assert AccountLookup.phone("+998 (90) 123-45-67").key == "phone:+998901234567"
    assert AccountLookup.telegram(42).key == "tg:42"
    assert AccountLookup.from_login("a@b.uz").kind == "email"
    assert AccountLookup.from_login("+998901234567").kind == "phone"


@pytest.mark.parametrize("phone", ["901234567", "+0123456789", "+99890", "telefon"])
def test_account_lookup_rejects_bad_phone(phone: str) -> None:
    with pytest.raises(ValidationFailed, match="validation.phone"):
        AccountLookup.phone(phone)


# --- Ruxsatlar ---


def _principal(grants: dict[str, Scope], modules: set[str]) -> Principal:
    return Principal(
        account_id=uuid4(),
        tenant_id=uuid4(),
        membership_id=uuid4(),
        session_id=None,
        display_name="x",
        locale="uz",
        roles=frozenset(),
        grants=grants,
        enabled_modules=frozenset(modules),
    )


def test_widest_scope_wins_when_roles_overlap() -> None:
    grants = merge_grants(
        [("members.read", "own"), ("members.read", "all"), ("audit.read", "team")]
    )
    assert grants == {"members.read": Scope.ALL, "audit.read": Scope.TEAM}


def test_scope_ordering() -> None:
    principal = _principal({"members.read": Scope.TEAM}, {"platform"})
    assert principal.can("members.read")
    assert principal.can("members.read", Scope.TEAM)
    assert not principal.can("members.read", Scope.ALL)
    assert not principal.can("members.manage")


def test_disabled_module_revokes_its_permissions_even_for_owner() -> None:
    owner = _principal({"*": Scope.ALL}, {"platform"})
    assert owner.can("tenant.manage")
    assert not owner.can("finance.view_margin")
    assert "finance.view_margin" not in owner.effective_permissions()
    assert _principal({"*": Scope.ALL}, {"platform", "finance"}).can("finance.view_margin")


def test_unknown_permission_is_a_programming_error() -> None:
    with pytest.raises(LookupError):
        _principal({}, {"platform"}).can("deals.no_such_permission")


# --- Modullar va shablonlar ---


def test_module_catalog_is_consistent() -> None:
    assert len(all_permissions()) == len(set(all_permissions()))
    for module in MODULES.values():
        assert all(dep in MODULES for dep in module.depends_on), module.key
        # Asosiy modul yoqiladigan modulga bog'liq bo'la olmaydi.
        if module.core:
            assert all(dep in CORE_MODULES for dep in module.depends_on), module.key
    assert missing_dependencies(set(MODULES)) == {}
    assert missing_dependencies({"platform", "credit"}) == {"credit": ["crm", "finance"]}


def test_all_templates_are_valid() -> None:
    keys = available_templates()
    assert {"dealer_wholesale", "services"} <= set(keys)
    for key in keys:
        template = load_template(key)
        assert template.key == key
        assert CORE_MODULES - {"platform"} <= set(template.enabled_modules)


def test_templates_differ_in_industry_specifics() -> None:
    """Universallik: sohaga xos modullar faqat tegishli shablonda."""
    dealer, services = load_template("dealer_wholesale"), load_template("services")
    assert "stone_tools" in dealer.enabled_modules
    assert not {"stone_tools", "warehouse", "export"} & set(services.enabled_modules)
    assert {r.code for r in dealer.roles} != {r.code for r in services.roles}


def test_template_validation_rejects_broken_templates() -> None:
    valid = load_template("services").model_dump()
    broken_cases = [
        {"optional_modules": ["crm"]},  # asosiy modul "yoqiladigan" emas
        {"optional_modules": ["stone_tools"]},  # bog'liqligi (warehouse) yoqilmagan
        {"optional_modules": ["no_such_module"]},
        {"roles": [r for r in valid["roles"] if r["code"] != "owner"]},
        {"roles": [*valid["roles"], valid["roles"][0]]},
        {"default_language": "en"},
    ]
    for override in broken_cases:
        with pytest.raises(ValueError):
            Template.model_validate({**valid, **override})

    intruder = {**valid["roles"][1], "permissions": [{"code": "*", "scope": "all"}]}
    with pytest.raises(ValueError, match="faqat `owner`"):
        Template.model_validate({**valid, "roles": [valid["roles"][0], intruder]})


def test_unknown_template_is_rejected() -> None:
    for key in ("no_such_template", "../services", "services/../services"):
        with pytest.raises(ValidationFailed, match="validation.unknown_template"):
            load_template(key)


# --- i18n ---


def _catalog(lang: str) -> dict[str, str]:
    path = SRC / "packages" / "core" / "src" / "platform_core" / "locales" / f"{lang}.json"
    data: dict[str, str] = json.loads(path.read_text(encoding="utf-8"))
    return data


def test_locales_have_identical_keys() -> None:
    catalogs = [_catalog(lang) for lang in i18n.SUPPORTED]
    assert all(set(catalog) == set(catalogs[0]) for catalog in catalogs)
    assert all(value.strip() for catalog in catalogs for value in catalog.values())


def test_every_error_code_in_source_is_translated() -> None:
    """Kodda ishlatilgan har bir xato kaliti uchala tilda ham bor (CLAUDE.md 11, 13)."""
    pattern = re.compile(
        r"(?:AppError|AuthError|PermissionDenied|NotFound|Conflict|ValidationFailed|RateLimited)"
        r"\(\s*\"([a-z_]+\.[a-z_0-9]+)\""
    )
    default_codes = re.compile(r"default_code = \"([a-z_]+\.[a-z_0-9]+)\"")
    used: set[str] = set()
    for folder in ("packages", "apps"):
        for path in (SRC / folder).rglob("*.py"):
            source = path.read_text(encoding="utf-8")
            used |= set(pattern.findall(source)) | set(default_codes.findall(source))
    assert len(used) > 20
    assert used - set(_catalog("uz")) == set()


def test_language_negotiation() -> None:
    assert i18n.pick_language("ru-RU,ru;q=0.9,en;q=0.8") == "ru"
    assert i18n.pick_language("fr-FR,en;q=0.5") == "en"
    assert i18n.pick_language(None) == "uz"
    assert i18n.pick_language("zh-CN,zh;q=0.9") == "zh"
    assert i18n.translate("auth.forbidden", "en") == "You do not have permission for this action."
    assert i18n.translate("no.such.key", "ru") == "no.such.key"


def test_localized_fallback_prefers_english_for_foreign_languages() -> None:
    from platform_core.i18n import localized

    name = {"uz": "Silliqlangan", "ru": "Полированный", "en": "Polished"}
    assert localized(name, "zh") == "Polished"
    assert localized(name, "tr") == "Polished"
    assert localized(name, "ru") == "Полированный"
    assert localized({"uz": "Nav"}, "zh") == "Nav"
    assert localized({"en": "Grade"}, "ru") == "Grade"
    assert localized({}, "uz") == ""


def test_strip_sensitive_cleans_nested_json() -> None:
    """Tender smetasi kabi JSONB ichidagi foyda ham marja ruxsatisiz kesiladi (4.2)."""
    from uuid import uuid4

    from platform_core.rbac import Principal
    from platform_core.resources import strip_sensitive

    principal = Principal(
        account_id=uuid4(),
        tenant_id=uuid4(),
        membership_id=uuid4(),
        session_id=None,
        display_name="M",
        locale="uz",
        roles=frozenset({"manager"}),
        grants={"radar.read": "all"},
        enabled_modules=frozenset({"radar"}),
    )
    data = {
        "title": "Lot",
        "profit": "10",
        "estimate": {"total": "100", "profit_estimate": "30", "items": [{"cost_price": "5"}]},
        "summary": {"profit_estimate": "30", "need": "plitka"},
    }
    out = strip_sensitive(principal, data)
    assert out == {
        "title": "Lot",
        "estimate": {"total": "100", "items": [{}]},
        "summary": {"need": "plitka"},
    }


def test_vulnerable_pillow_imagemath_is_not_reachable() -> None:
    """CI'dagi pip-audit istisnosi (CVE-2026-137940, pillow) faqat `ImageMath` ishlatilmaganda o'rinli.
    Kim uni bizning kodda yoki fpdf2 ichida ishlata boshlasa — istisno olib tashlanishi kerak."""
    import fpdf

    ours = [SRC / name for name in ("apps/api/src", "apps/workers/src", "connectors/src")]
    roots = [*ours, SRC / "packages/core/src", Path(fpdf.__file__).parent]
    files = [path for root in roots for path in root.rglob("*.py")]
    assert len(files) > 100, "manba papkalari topilmadi — tekshiruv hech narsani ko'rmayapti"
    found = [str(p) for p in files if "ImageMath" in p.read_text(encoding="utf-8")]
    assert found == []
