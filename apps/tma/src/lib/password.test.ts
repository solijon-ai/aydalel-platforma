import { describe, expect, it } from "vitest";
import { passwordProblem } from "./password";

const ok = { current: "eski-parol-123", next: "yangi-parol-456", repeat: "yangi-parol-456" };

describe("parol formasi", () => {
  it("to'g'ri forma — muammo yo'q", () => {
    expect(passwordProblem(ok, true)).toBeNull();
  });

  it("parol bor bo'lsa hozirgisi majburiy", () => {
    expect(passwordProblem({ ...ok, current: "" }, true)).toBe("profile.err_current");
  });

  it("parol yo'q bo'lsa hozirgisi so'ralmaydi", () => {
    expect(passwordProblem({ ...ok, current: "" }, false)).toBeNull();
  });

  it("qisqa, mos kelmagan va eskisi bilan bir xil parol", () => {
    expect(passwordProblem({ ...ok, next: "qisqa", repeat: "qisqa" }, true)).toBe(
      "profile.err_short",
    );
    expect(passwordProblem({ ...ok, repeat: "boshqa-parol-789" }, true)).toBe(
      "profile.err_mismatch",
    );
    expect(passwordProblem({ ...ok, next: ok.current, repeat: ok.current }, true)).toBe(
      "profile.err_same",
    );
  });
});
