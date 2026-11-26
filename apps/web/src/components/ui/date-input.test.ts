import { describe, expect, it } from "vitest";
import { toggleCode, splitCodes } from "@/components/data/MultiChoice";
import { displayDateToIso, isoToDisplayDate, maskDateText } from "./date-input";

describe("date input helpers", () => {
  it("converts between ISO and the interface format", () => {
    expect(isoToDisplayDate("2026-11-25")).toBe("25.11.2026");
    expect(isoToDisplayDate("2026-11-25T10:00:00Z")).toBe("25.11.2026");
    expect(isoToDisplayDate("")).toBe("");
    expect(displayDateToIso("25.11.2026")).toBe("2026-11-25");
    expect(displayDateToIso("5.1.2026")).toBe("2026-01-05");
    expect(displayDateToIso("25112026")).toBe("2026-11-25");
  });

  it("rejects impossible or incomplete dates", () => {
    expect(displayDateToIso("31.02.2026")).toBeNull();
    expect(displayDateToIso("25.13.2026")).toBeNull();
    expect(displayDateToIso("25.11.26")).toBeNull();
    expect(displayDateToIso("abc")).toBeNull();
    expect(displayDateToIso("29.02.2028")).toBe("2028-02-29");
  });

  it("inserts dots while typing digits and keeps typed dots", () => {
    expect(maskDateText("2")).toBe("2");
    expect(maskDateText("2511")).toBe("25.11");
    expect(maskDateText("25112026")).toBe("25.11.2026");
    expect(maskDateText("5.1.2026")).toBe("5.1.2026");
    expect(maskDateText("25a11")).toBe("25.11");
  });
});

describe("multi-choice value", () => {
  it("keeps a comma-separated list and toggles one code", () => {
    expect(splitCodes(" a, b ,, c ")).toEqual(["a", "b", "c"]);
    expect(toggleCode("a, b", "c")).toBe("a, b, c");
    expect(toggleCode("a, b, c", "b")).toBe("a, c");
    expect(toggleCode("", "x")).toBe("x");
  });
});
