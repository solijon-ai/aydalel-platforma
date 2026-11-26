import { describe, expect, it } from "vitest";
import type { Me } from "../api/types";
import { loadedResourceUrls } from "../offline/serviceWorker";
import { forgetMe, OFFLINE_ME_MAX_AGE_MS, offlineMeKey, recallMe, rememberMe } from "./offlineMe";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

const me = {
  display_name: "Sinov Menejer",
  permissions: { "visits.manage": "own" },
} as unknown as Me;

describe("offline profile", () => {
  it("remembers the profile per Telegram user", () => {
    const storage = memory();
    rememberMe(storage, "42", me, 1_000);
    expect(recallMe(storage, "42", 2_000)).toEqual(me);
    expect(recallMe(storage, "43", 2_000)).toBeNull();
  });

  it("never stores a profile without a known Telegram user", () => {
    const storage = memory();
    rememberMe(storage, null, me);
    expect(storage.map.size).toBe(0);
    expect(recallMe(storage, null)).toBeNull();
  });

  it("drops a stale or broken record", () => {
    const storage = memory();
    rememberMe(storage, "42", me, 0);
    expect(recallMe(storage, "42", OFFLINE_ME_MAX_AGE_MS + 1)).toBeNull();
    storage.setItem(offlineMeKey("42"), "{not json");
    expect(recallMe(storage, "42")).toBeNull();
    storage.setItem(offlineMeKey("42"), JSON.stringify({ savedAt: "x", me }));
    expect(recallMe(storage, "42")).toBeNull();
  });

  it("forgets the profile on company switch", () => {
    const storage = memory();
    rememberMe(storage, "42", me);
    forgetMe(storage, "42");
    expect(recallMe(storage, "42")).toBeNull();
  });
});

describe("service worker precache list", () => {
  it("sends the page without its hash plus loaded http resources", () => {
    const urls = loadedResourceUrls("https://app.test/tma/#/more/visits", [
      { name: "https://app.test/tma/assets/index-abc.js" },
      { name: "https://telegram.org/js/telegram-web-app.js?59" },
      { name: "data:image/png;base64,AAAA" },
      { name: "https://app.test/tma/assets/index-abc.js" },
    ]);
    expect(urls).toEqual([
      "https://app.test/tma/",
      "https://app.test/tma/assets/index-abc.js",
      "https://telegram.org/js/telegram-web-app.js?59",
    ]);
  });
});
