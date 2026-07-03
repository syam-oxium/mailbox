"use client";

import * as React from "react";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";

interface PlanOption {
  value: string;
  title: string;
  description: string;
}

const PLAN_OPTIONS: readonly PlanOption[] = [
  {
    value: "starter",
    title: "Starter",
    description: "For solo makers shipping their first project.",
  },
  {
    value: "growth",
    title: "Growth",
    description: "For small teams that need more seats and analytics.",
  },
  {
    value: "scale",
    title: "Scale",
    description: "For organizations with advanced security needs.",
  },
];

export default function RadioGroupDemo() {
  const [plan, setPlan] = React.useState<string>("growth");

  return (
    <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-sm">
      <div className="mb-4">
        <h3 className="text-base font-semibold text-foreground">
          Choose a plan
        </h3>
        <p className="text-sm text-muted-foreground">
          Switch tiers at any time from your billing settings.
        </p>
      </div>

      <RadioGroup value={plan} onValueChange={setPlan} className="gap-3">
        {PLAN_OPTIONS.map((option) => (
          <Label
            key={option.value}
            htmlFor={`plan-${option.value}`}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent/50"
          >
            <RadioGroupItem
              id={`plan-${option.value}`}
              value={option.value}
              className="mt-0.5"
            />
            <span className="grid gap-1">
              <span className="text-sm font-medium text-foreground">
                {option.title}
              </span>
              <span className="text-sm font-normal text-muted-foreground">
                {option.description}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}
