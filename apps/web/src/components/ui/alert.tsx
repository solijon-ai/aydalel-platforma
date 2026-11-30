import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

/** shadcn `Alert` — sahifa ichidagi doimiy xabar (toast emas): ogohlantirish, xato, muvaffaqiyat. */
const VARIANTS = {
  default: { box: "bg-card text-foreground", icon: Info, iconClass: "text-primary" },
  info: { box: "border-primary/30 bg-primary/5", icon: Info, iconClass: "text-primary" },
  success: { box: "border-success/30 bg-success/5", icon: CircleCheck, iconClass: "text-success" },
  warning: {
    box: "border-warning/40 bg-warning/10",
    icon: TriangleAlert,
    iconClass: "text-[oklch(0.55_0.13_75)] dark:text-warning",
  },
  destructive: {
    box: "border-destructive/30 bg-destructive/5 text-destructive",
    icon: CircleAlert,
    iconClass: "text-destructive",
  },
} satisfies Record<string, { box: string; icon: LucideIcon; iconClass: string }>;

export type AlertVariant = keyof typeof VARIANTS;

export function Alert({
  variant = "default",
  title,
  icon,
  action,
  className,
  children,
}: {
  variant?: AlertVariant;
  title?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const v = VARIANTS[variant];
  const Icon = icon ?? v.icon;
  return (
    <div
      role={variant === "destructive" || variant === "warning" ? "alert" : "status"}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-sm",
        v.box,
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", v.iconClass)} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title ? <p className="font-medium leading-snug">{title}</p> : null}
        {children ? (
          <div className={cn("leading-relaxed", title && "text-muted-foreground")}>{children}</div>
        ) : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}
