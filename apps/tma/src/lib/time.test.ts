import { describe, expect, it } from "vitest";
import { formatDate, formatTime } from "./time";

describe("time formatting (ICU'siz, hamma WebView'da bir xil)", () => {
  const iso = new Date(2026, 10, 5, 9, 7).toISOString();

  it("o'zbekcha oy nomi", () => {
    expect(formatDate(iso, "uz")).toBe("5 noy");
    expect(formatDate(iso, "ru")).toBe("5 ноя");
    expect(formatDate(iso, "en")).toBe("Nov 5");
  });

  it("24 soatlik vaqt", () => {
    expect(formatTime(iso)).toBe("09:07");
  });
});
