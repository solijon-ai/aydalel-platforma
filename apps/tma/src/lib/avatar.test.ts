import { describe, expect, it } from "vitest";
import { squareCrop } from "./avatar";

describe("profil rasmi kesimi", () => {
  it("eni katta rasm — markazdan kvadrat", () => {
    expect(squareCrop(1600, 900)).toEqual({ sx: 350, sy: 0, side: 900 });
  });
  it("bo'yi katta rasm — markazdan kvadrat", () => {
    expect(squareCrop(900, 1600)).toEqual({ sx: 0, sy: 350, side: 900 });
  });
  it("kvadrat rasm o'zgarmaydi", () => {
    expect(squareCrop(512, 512)).toEqual({ sx: 0, sy: 0, side: 512 });
  });
});
