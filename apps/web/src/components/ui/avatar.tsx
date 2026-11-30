import { cn } from "@/lib/utils";

/** Ism bosh harflari gradient doirada — rasm o'rniga (xodim, mijoz). */
const AVATAR_GRADIENTS = [
  "from-[var(--color-brand)] to-[var(--color-brand-deep)]",
  "from-[var(--color-brand)] to-[var(--color-brand)]",
  "from-[var(--color-brand)] to-[var(--color-brand-deep)]",
  "from-[var(--color-brand)] to-[var(--color-brand)]",
];

export function Avatar({
  name,
  index = 0,
  className,
}: {
  name: string;
  index?: number;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white shadow-md ring-2 ring-card",
        AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length],
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}
