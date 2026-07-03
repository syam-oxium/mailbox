"use client";

import * as React from "react";

import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export default function SwitchDemo() {
  const [enabled, setEnabled] = React.useState(false);

  return (
    <div className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-border bg-card p-6 shadow-soft">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <Label htmlFor="airplane-mode">Airplane mode</Label>
          <p className="text-sm text-muted-foreground">
            Disable all wireless connections.
          </p>
        </div>
        <Switch
          id="airplane-mode"
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-label="Toggle airplane mode"
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Airplane mode is currently{" "}
        <span className="font-medium text-foreground">
          {enabled ? "on" : "off"}
        </span>
        .
      </p>
    </div>
  );
}
