
"use client";

import React from "react";
import Link from "next/link";
import { KeyRound, Settings, Terminal } from "lucide-react";

export function OpenAIConfigBanner({
  message,
  instructions,
  compact = false,
}: {
  message?: string | null;
  instructions?: string[];
  compact?: boolean;
}) {
  const steps =
    instructions && instructions.length > 0
      ? instructions
      : [
          "Open backend/.env in your project.",
          "Set GROQ_API_KEY=your_groq_api_key.",
          "Set GROQ_CHAT_MODEL=openai/gpt-oss-120b.",
          "Restart the FastAPI backend server and verify in Settings.",
        ];

  return (
    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
            <KeyRound className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-amber-100">
              Groq API Credentials Required
            </h4>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-200/80">
              {message ||
                "Groq API credentials are not configured on the backend. AI chat and strategy generation require a valid Groq API key."}
            </p>
          </div>
        </div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-100 transition hover:bg-amber-500/25"
        >
          <Settings className="h-3.5 w-3.5" />
          Check Settings
        </Link>
      </div>

      {!compact && (
        <div className="mt-3 rounded-xl border border-slate-800/80 bg-navy-950/75 p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            <Terminal className="h-3 w-3 text-purple-400" />
            Configuration Steps
          </div>
          <ol className="space-y-1 text-xs text-slate-300">
            {steps.map((s, idx) => (
              <li key={idx} className="font-mono text-[11px] text-slate-300">
                {idx + 1}. {s}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
