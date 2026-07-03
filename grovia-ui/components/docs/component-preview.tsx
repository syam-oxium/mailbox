"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CodeBlock } from "@/components/docs/code-block";

interface ComponentPreviewProps {
  code: string;
  fileName?: string;
  /** The live demo to render in the Preview tab. */
  children: React.ReactNode;
  className?: string;
  /** Vertically align the preview content (default centers it). */
  align?: "center" | "start";
}

export function ComponentPreview({
  code,
  fileName,
  children,
  className,
  align = "center",
}: ComponentPreviewProps) {
  return (
    <Tabs defaultValue="preview" className={cn("w-full", className)}>
      <TabsList>
        <TabsTrigger value="preview">Preview</TabsTrigger>
        <TabsTrigger value="code">Code</TabsTrigger>
      </TabsList>

      <TabsContent value="preview" className="mt-3">
        <div
          className={cn(
            "relative flex min-h-[360px] w-full justify-center rounded-xl border border-border/60 bg-card p-8 shadow-soft",
            align === "center" ? "items-center" : "items-start"
          )}
        >
          <div className="bg-plus-grid pointer-events-none absolute inset-0 rounded-xl opacity-40" />
          <div className="relative flex w-full max-w-full flex-col items-center justify-center">
            {children}
          </div>
        </div>
      </TabsContent>

      <TabsContent value="code" className="mt-3">
        <CodeBlock code={code} fileName={fileName} />
      </TabsContent>
    </Tabs>
  );
}
