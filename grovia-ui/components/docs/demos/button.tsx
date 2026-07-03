"use client";

import * as React from "react";
import { ArrowRight, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function ButtonDemo() {
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button>Get started</Button>
        <Button variant="outline">Contact us</Button>
        <Button variant="secondary">Learn more</Button>
        <Button variant="ghost">Skip for now</Button>
        <Button variant="highlight">Upgrade plan</Button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button size="sm">Small</Button>
        <Button size="default">Default</Button>
        <Button size="lg">Large</Button>
        <Button>
          Continue
          <ArrowRight />
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {/* Icon-only buttons MUST have an accessible name via aria-label */}
        <Button size="icon" aria-label="Add item">
          <Plus />
        </Button>
        <Button size="icon-sm" variant="outline" aria-label="Add item">
          <Plus />
        </Button>
      </div>
    </div>
  );
}
