import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));

const { POST } = await import("@/app/api/revalidate/route");

const TOKEN = "t".repeat(48);

function request(token?: string) {
  const headers: Record<string, string> = token ? { "x-revalidate-token": token } : {};
  return new NextRequest("http://127.0.0.1:3000/api/revalidate", { method: "POST", headers });
}

describe("ichki kesh yangilash (/api/revalidate)", () => {
  beforeEach(() => {
    revalidatePath.mockClear();
    vi.stubEnv("SITE_REVALIDATE_TOKEN", TOKEN);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("to'g'ri token: barcha sahifalar yangilanadi va til yo'llari qaytadi", async () => {
    const res = POST(request(TOKEN));
    expect(res.status).toBe(200);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    const body = (await res.json()) as { paths: string[] };
    expect(body.paths).toContain("/uz");
  });

  it("tokensiz yoki noto'g'ri token — 404, kesh tegilmaydi", () => {
    for (const token of [undefined, "", "x", `${TOKEN}x`, "u".repeat(48)]) {
      expect(POST(request(token)).status).toBe(404);
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("serverda token sozlanmagan bo'lsa — hech kimga ochilmaydi", () => {
    vi.stubEnv("SITE_REVALIDATE_TOKEN", "");
    expect(POST(request("")).status).toBe(404);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
