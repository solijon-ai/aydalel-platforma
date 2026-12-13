import { describe, expect, it } from "vitest";
import { externalFileUrl } from "./files";

describe("externalFileUrl", () => {
  it("uses full https links directly (external photos, like the site)", () => {
    expect(externalFileUrl("https://images.example.com/a.jpg?w=800")).toBe(
      "https://images.example.com/a.jpg?w=800",
    );
  });

  it("keeps storage keys and unsafe schemes for the signed-link endpoint", () => {
    expect(externalFileUrl("tenants/t1/visits/photo.jpg")).toBeNull();
    expect(externalFileUrl("http://images.example.com/a.jpg")).toBeNull();
    expect(externalFileUrl("javascript:alert(1)")).toBeNull();
    expect(externalFileUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(externalFileUrl("")).toBeNull();
    expect(externalFileUrl(null)).toBeNull();
  });
});
