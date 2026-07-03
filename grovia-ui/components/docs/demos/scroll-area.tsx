"use client";

import * as React from "react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";

const TAGS: ReadonlyArray<string> = [
  "Next.js",
  "React",
  "TypeScript",
  "Tailwind CSS",
  "Radix UI",
  "Framer Motion",
  "Zustand",
  "TanStack Query",
  "Zod",
  "Prisma",
  "tRPC",
  "Vitest",
  "Playwright",
  "Storybook",
  "ESLint",
];

export default function ScrollAreaDemo() {
  return (
    <ScrollArea className="h-72 w-64 rounded-md border">
      <div className="p-4">
        <h4 className="mb-4 text-sm font-medium leading-none">Tags</h4>
        {TAGS.map((tag) => (
          <React.Fragment key={tag}>
            <div className="text-sm">{tag}</div>
            <Separator className="my-2" />
          </React.Fragment>
        ))}
      </div>
    </ScrollArea>
  );
}
