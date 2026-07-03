"use client";

import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";

export default function SpinnerDemo() {
  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex items-end gap-8">
        <div className="flex flex-col items-center gap-2">
          <Spinner size="sm" />
          <span className="text-xs text-muted-foreground">sm</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Spinner size="default" />
          <span className="text-xs text-muted-foreground">default</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Spinner size="lg" />
          <span className="text-xs text-muted-foreground">lg</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Spinner size="xl" />
          <span className="text-xs text-muted-foreground">xl</span>
        </div>
      </div>

      <Button disabled>
        <Spinner size="sm" className="text-current" aria-label="Saving" />
        Loading
      </Button>
    </div>
  );
}
