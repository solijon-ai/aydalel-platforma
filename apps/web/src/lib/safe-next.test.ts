import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps paths inside the panel", () => {
    expect(safeNext("/deals?stage=won#top")).toBe("/deals?stage=won#top");
    expect(safeNext("/contacts/123")).toBe("/contacts/123");
  });
  it("rejects paths the browser would send to another site", () => {
    for (const bad of [
      "//evil.com",
      "/\\evil.com",
      "/\tevil.com",
      "/\t/evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "/login?next=/x",
      "",
      null,
    ]) {
      expect(safeNext(bad)).toBeNull();
    }
  });
});
