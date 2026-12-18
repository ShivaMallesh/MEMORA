import React from "react";
import { cn, PLATFORM_COLORS, STATUS_COLORS } from "@/lib/format";

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-300",
        className
      )}
    >
      {children}
    </span>
  );
}

export function PlatformBadge({ platform }: { platform: string }) {
  return (
    <Badge className={PLATFORM_COLORS[platform] || "bg-slate-800 text-slate-300 border-slate-700"}>
      {platform}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge className={cn("capitalize", STATUS_COLORS[status] || "bg-slate-800 text-slate-300")}>
      {status.replace("_", " ")}
    </Badge>
  );
}
