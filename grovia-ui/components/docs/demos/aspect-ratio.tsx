"use client";

import { AspectRatio } from "@/components/ui/aspect-ratio";

export default function AspectRatioDemo() {
  return (
    <div className="w-full max-w-md">
      <AspectRatio ratio={16 / 9} className="overflow-hidden rounded-lg border">
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-pink-200 via-purple-200 to-sky-200">
          <span className="text-sm font-medium text-purple-900/80">
            16 / 9
          </span>
        </div>
      </AspectRatio>
    </div>
  );
}
