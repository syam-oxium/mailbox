"use client";

import * as React from "react";

import { DirectionProvider, type Direction } from "@/components/ui/direction";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function DirectionDemo() {
  const [dir, setDir] = React.useState<Direction>("ltr");

  const toggle = () => setDir((prev) => (prev === "ltr" ? "rtl" : "ltr"));

  return (
    <div className="w-full max-w-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-foreground">
          Direction: <span className="font-mono uppercase">{dir}</span>
        </span>
        <Button size="sm" variant="outline" onClick={toggle}>
          Switch to {dir === "ltr" ? "RTL" : "LTR"}
        </Button>
      </div>

      <DirectionProvider dir={dir}>
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5 text-start shadow-soft">
          <div className="space-y-1.5">
            <Label htmlFor="grovia-name">Full name</Label>
            <Input
              id="grovia-name"
              placeholder="Layla Hassan"
              defaultValue="Layla Hassan"
            />
          </div>

          <p className="text-sm text-muted-foreground">
            Notice how labels, inputs, and buttons re-flow to follow the active
            reading direction.
          </p>

          <div className="flex items-center gap-2">
            <Button size="sm">Save profile</Button>
            <Button size="sm" variant="ghost">
              Cancel
            </Button>
          </div>
        </div>
      </DirectionProvider>
    </div>
  );
}
