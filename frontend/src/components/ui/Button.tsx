import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/format";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className,
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      "bg-gradient-to-r from-brand-violet to-brand-blue text-white shadow-glow hover:brightness-110 border border-white/10",
    secondary:
      "bg-slate-800/80 text-slate-200 border border-slate-700/80 hover:bg-slate-800 hover:border-slate-600",
    ghost:
      "bg-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent",
    danger:
      "bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25",
  };

  const sizes = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-9 px-4 text-sm rounded-xl gap-2",
    lg: "h-10 px-5 text-sm rounded-xl gap-2",
  };

  return (
    <button
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-medium transition duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}
