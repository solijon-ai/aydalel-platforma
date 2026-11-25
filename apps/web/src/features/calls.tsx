"use client";

/** Davomiylik: 125 → "2:05" (soat bo'lsa "1:02:05"). */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  const s = Math.max(0, Math.trunc(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function Duration({ seconds }: { seconds: number | null | undefined }) {
  return <span className="tabular-nums">{formatDuration(seconds)}</span>;
}
