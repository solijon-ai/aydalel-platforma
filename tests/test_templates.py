"""Har bir soha shabloni yuklanadi va barcha `seed` bo'limlari to'g'ri (CI'da)."""

from __future__ import annotations

import subprocess
import sys

import pytest

from platform_core.modules import all_permissions
from platform_core.services import template_data
from platform_core.templates import available_templates, load_template


@pytest.mark.parametrize("key", available_templates())
def test_template_seed_sections_are_valid(key: str) -> None:
    template = load_template(key)
    template_data.validate_seed(template.seed)
    assert {"units", "pipelines", "lost_reasons", "price_lists"} <= set(template.seed)


def test_admin_role_gets_everything_except_owner_secrets() -> None:
    template = load_template("dealer_wholesale")
    admin = next(r for r in template.roles if r.code == "admin")
    codes = {p.code for p in admin.permissions}
    assert "finance.view_margin" not in codes
    assert "data.bulk_export" not in codes
    assert codes >= set(all_permissions()) - {
        "finance.view_margin",
        "data.bulk_export",
        "billing.manage",
    }


def test_unknown_seed_section_is_rejected() -> None:
    with pytest.raises(ValueError, match="noma'lum"):
        template_data.validate_seed({"no_such_section": []})


def test_demo_records_resolve_without_api() -> None:
    """`seed-demo` buyrug'i API'siz ishlaydi: `records` bo'limidagi har bir resurs toza jarayonda
    ham ro'yxatdan topilishi kerak (aks holda demo yuklash KeyError bilan to'xtaydi).
    """
    code = (
        "import yaml\n"
        "from platform_core import demo_data, resources\n"
        "from platform_core.templates import available_templates\n"
        "demo_data.load_all_resources()\n"
        "for key in available_templates():\n"
        "    path = demo_data.demo_path(key)\n"
        "    if not path.exists():\n"
        "        continue\n"
        "    data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}\n"
        "    missing = [k for k in data.get('records', {}) if k not in resources.REGISTRY]\n"
        "    assert not missing, (key, missing)\n"
    )
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-c", code], capture_output=True, text=True, check=False
    )
    assert result.returncode == 0, result.stderr
