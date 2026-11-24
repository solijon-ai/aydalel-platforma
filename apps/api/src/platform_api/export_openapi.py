"""OpenAPI sxemasini `packages/shared-types/openapi.json` ga yozadi (frontend turlari uchun)."""

from __future__ import annotations

import json
from pathlib import Path

from platform_api.main import app

TARGET = Path(__file__).resolve().parents[4] / "packages" / "shared-types" / "openapi.json"


def main() -> None:
    TARGET.write_text(json.dumps(app.openapi(), ensure_ascii=False, indent=1), encoding="utf-8")
    print(TARGET)


if __name__ == "__main__":
    main()
