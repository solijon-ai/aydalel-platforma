"""Import fayllarini o'qish chegaralari (xotira himoyasi)."""

from __future__ import annotations


def test_parse_file_stops_at_row_cap() -> None:
    """Juda ko'p qatorli fayl to'liq o'qilmaydi: chegaradan oshganda darhol rad etiladi."""
    from platform_core.errors import ValidationFailed
    from platform_core.services import imports

    rows = "\n".join(f"{i},x" for i in range(imports.MAX_RAW_ROWS + 5))
    try:
        imports.parse_file("big.csv", ("name,phone\n" + rows).encode())
    except ValidationFailed as exc:
        assert exc.code == "import.too_many_rows"
    else:
        raise AssertionError("chegaradan oshgan fayl qabul qilindi")
