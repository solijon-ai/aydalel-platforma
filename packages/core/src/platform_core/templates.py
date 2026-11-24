"""Soha shablonlari: `templates/<kalit>/template.yaml`.

Shablon — kod emas, ma'lumot. Yangi tenant ochilganda rollar, modullar, tillar va valyuta
shu yerdan olinadi. Aydalel'ga xos narsa yadroda emas, `dealer_wholesale` shablonida turadi.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Self

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

from platform_core.config import get_settings
from platform_core.errors import ValidationFailed
from platform_core.i18n import SUPPORTED
from platform_core.modules import (
    CORE_MODULES,
    MODULES,
    WILDCARD,
    all_permissions,
    is_permission,
    missing_dependencies,
)


class LocalizedText(BaseModel):
    model_config = ConfigDict(extra="forbid")
    uz: str
    ru: str
    en: str


class TemplatePermission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str
    scope: Literal["own", "team", "all"] = "all"

    @model_validator(mode="after")
    def _known(self) -> Self:
        if self.code != WILDCARD and not is_permission(self.code):
            raise ValueError(f"noma'lum ruxsat: {self.code}")
        return self


class TemplateRole(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(pattern=r"^[a-z][a-z0-9_]{1,39}$")
    name: LocalizedText
    requires_2fa: bool = False
    permissions: list[TemplatePermission] = []
    # Administrator kabi keng rol: katalogdagi barcha ruxsatlar, ro'yxatdagilardan tashqari.
    # Katalogga yangi ruxsat qo'shilsa, shablonni o'zgartirmasdan rolga tushadi.
    all_permissions_except: list[str] | None = None

    @model_validator(mode="after")
    def _expand(self) -> Self:
        if self.all_permissions_except is not None:
            unknown = [p for p in self.all_permissions_except if not is_permission(p)]
            if unknown:
                raise ValueError(f"noma'lum ruxsat: {unknown}")
            listed = {p.code for p in self.permissions}
            excluded = set(self.all_permissions_except)
            self.permissions = [
                *self.permissions,
                *(
                    TemplatePermission(code=code)
                    for code in all_permissions()
                    if code not in excluded and code not in listed
                ),
            ]
            self.all_permissions_except = None
        return self


class Template(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key: str
    name: LocalizedText
    description: LocalizedText
    languages: list[str] = ["uz", "ru", "en"]
    default_language: str = "uz"
    base_currency: str = Field(default="UZS", pattern=r"^[A-Z]{3}$")
    timezone: str = "Asia/Tashkent"
    optional_modules: list[str] = []
    roles: list[TemplateRole]
    # Tenant sozlamalari (services/settings.DEFAULTS ustidan) va modul ma'lumotlari.
    settings: dict[str, Any] = {}
    seed: dict[str, list[dict[str, Any]]] = {}

    @property
    def enabled_modules(self) -> list[str]:
        """Asosiy modullar doim yoqilgan; shablon faqat qo'shimchalarini tanlaydi."""
        return sorted((CORE_MODULES - {"platform"}) | set(self.optional_modules))

    @model_validator(mode="after")
    def _validate(self) -> Self:
        unknown = [m for m in self.optional_modules if m not in MODULES or m in CORE_MODULES]
        if unknown:
            raise ValueError(f"yoqiladigan modul emas: {unknown}")
        problems = missing_dependencies(set(self.enabled_modules) | {"platform"})
        if problems:
            raise ValueError(f"modul bog'liqliklari yetishmaydi: {problems}")
        if any(lang not in SUPPORTED for lang in self.languages):
            raise ValueError("interfeys tillari: uz, ru, en")
        if self.default_language not in self.languages:
            raise ValueError("default_language tillar ro'yxatida bo'lishi kerak")
        codes = [role.code for role in self.roles]
        if len(codes) != len(set(codes)):
            raise ValueError("rol kodlari takrorlangan")
        owner = next((role for role in self.roles if role.code == "owner"), None)
        if owner is None or [p.code for p in owner.permissions] != [WILDCARD]:
            raise ValueError("har bir shablonda '*' ruxsatli `owner` roli bo'lishi shart")
        if any(
            p.code == WILDCARD
            for role in self.roles
            if role.code != "owner"
            for p in role.permissions
        ):
            raise ValueError("'*' ruxsati faqat `owner` rolida bo'ladi")
        return self


@lru_cache
def _load(directory: Path, key: str) -> Template:
    path = directory / key / "template.yaml"
    if not key.replace("_", "").isalnum() or not path.is_file():
        raise ValidationFailed("validation.unknown_template", details={"template": key})
    with path.open(encoding="utf-8") as fh:
        template = Template.model_validate(yaml.safe_load(fh))
    if template.key != key:
        raise ValueError(f"{path}: `key` papka nomiga mos emas")
    return template


def load_template(key: str) -> Template:
    return _load(get_settings().templates_dir, key)


def available_templates() -> list[str]:
    directory = get_settings().templates_dir
    return sorted(p.parent.name for p in directory.glob("*/template.yaml"))
