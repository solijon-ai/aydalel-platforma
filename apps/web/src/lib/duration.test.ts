import { describe, expect, it } from "vitest";
import { formatDuration } from "./duration";

describe("formatDuration", () => {
  it("reads like speech", () => {
    expect(formatDuration(12, "uz")).toBe("12 daq");
    expect(formatDuration(185, "uz")).toBe("3 soat 5 daq");
    expect(formatDuration(120, "uz")).toBe("2 soat");
    expect(formatDuration(12254, "uz")).toBe("8 kun 12 soat");
    expect(formatDuration(12254, "ru")).toBe("8 дн 12 ч");
    expect(formatDuration(2880, "en")).toBe("2 d");
    expect(formatDuration(65, "zh")).toBe("1小时 5分钟");
  });

  it("handles missing values", () => {
    expect(formatDuration(null, "uz")).toBe("—");
    expect(formatDuration("abc", "uz")).toBe("—");
  });
});
