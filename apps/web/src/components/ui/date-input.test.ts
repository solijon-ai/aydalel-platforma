import { describe, expect, it } from "vitest";
import { toggleCode, splitCodes } from "@/components/data/MultiChoice";
import {
  displayDateToIso,
  isoToDisplayDate,
  maskDateText,
  maskTimeText,
  parseTimeText,
} from "./date-input";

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

describe("time text", () => {
  it("accepts common ways of typing a 24-hour time", () => {
    expect(parseTimeText("9")).toBe("09:00");
    expect(parseTimeText("930")).toBe("09:30");
    expect(parseTimeText("0930")).toBe("09:30");
    expect(parseTimeText("14:05")).toBe("14:05");
    expect(parseTimeText("14.05")).toBe("14:05");
    expect(parseTimeText(" 23:59 ")).toBe("23:59");
  });

  it("rejects impossible or unfinished times", () => {
    expect(parseTimeText("")).toBeNull();
    expect(parseTimeText("24:00")).toBeNull();
    expect(parseTimeText("12:60")).toBeNull();
    expect(parseTimeText("9:3")).toBeNull();
    expect(parseTimeText("ertaga")).toBeNull();
  });

  it("inserts the colon while typing", () => {
    expect(maskTimeText("09")).toBe("09");
    expect(maskTimeText("0930")).toBe("09:30");
    expect(maskTimeText("9:30")).toBe("9:30");
    expect(maskTimeText("14.05")).toBe("14:05");
    expect(maskTimeText("930")).toBe("930");
    expect(parseTimeText(maskTimeText("930"))).toBe("09:30");
    expect(maskTimeText("9a3b0c5")).toBe("93:05");
  });
});
