"use client";

import * as React from "react";

import { Progress } from "@/components/ui/progress";

export default function ProgressDemo() {
  const [value, setValue] = React.useState(0);

  React.useEffect(() => {
    const timer = setTimeout(() => setValue(66), 500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="w-full max-w-sm space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">
          Uploading files
        </span>
        <span className="text-sm tabular-nums text-muted-foreground">
          {value}%
        </span>
      </div>
      <Progress value={value} aria-label="Upload progress" />
      <p className="text-xs text-muted-foreground">
        Syncing your assets to the cloud. This may take a moment.
      </p>
    </div>
  );
}
