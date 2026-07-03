"use client";

import * as React from "react";

import { ButtonGroup } from "@/components/ui/button-group";
import { Button } from "@/components/ui/button";

type Range = "day" | "week" | "month";

const RANGES: ReadonlyArray<{ value: Range; label: string }> = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

export default function ButtonGroupDemo() {
  const [range, setRange] = React.useState<Range>("week");

  return (
    <div className="flex flex-col items-center gap-4">
      <ButtonGroup aria-label="Select time range">
        {RANGES.map(({ value, label }) => {
          const isActive = range === value;
          return (
            <Button
              key={value}
              type="button"
              variant={isActive ? "default" : "outline"}
              aria-pressed={isActive}
              onClick={() => setRange(value)}
            >
              {label}
            </Button>
          );
        })}
      </ButtonGroup>

      <p className="text-sm text-muted-foreground">
        Showing analytics for the past{" "}
        <span className="font-semibold text-foreground">{range}</span>.
      </p>
    </div>
  );
}
