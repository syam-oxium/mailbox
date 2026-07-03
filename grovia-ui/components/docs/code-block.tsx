"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";

import { cn } from "@/lib/utils";

interface CodeBlockProps {
  code: string;
  language?: string;
  fileName?: string;
  className?: string;
}

export function CodeBlock({
  code,
  language = "tsx",
  fileName,
  className,
}: CodeBlockProps) {
  const [copied, setCopied] = React.useState(false);

  const copy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      const t = setTimeout(() => setCopied(false), 2000);
      return () => clearTimeout(t);
    } catch {
      /* clipboard unavailable */
    }
  }, [code]);

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border/60 bg-[hsl(30_8%_11%)] text-[hsl(40_18%_92%)] shadow-soft",
        className
      )}
    >
      {fileName ? (
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs text-[hsl(40_10%_64%)]">
          <span className="font-mono">{fileName}</span>
          <span className="uppercase tracking-wide">{language}</span>
        </div>
      ) : null}

      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : "Copy code"}
        className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-[hsl(40_10%_72%)] opacity-0 transition-all hover:bg-white/10 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
      >
        {copied ? (
          <Check className="size-4 text-[hsl(150_50%_66%)]" />
        ) : (
          <Copy className="size-4" />
        )}
      </button>

      <pre className="scrollbar-soft overflow-x-auto p-4 text-[13px] leading-relaxed">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}
