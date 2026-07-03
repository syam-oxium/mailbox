"use client";

import * as React from "react";
import { ChevronsUpDown } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";

const earlierIntegrations: readonly string[] = [
  "Stripe billing sync",
  "Slack notifications",
  "Notion knowledge base",
];

export default function CollapsibleDemo() {
  const [open, setOpen] = React.useState(false);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="w-full max-w-sm space-y-2"
    >
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card px-4 py-3 shadow-soft">
        <h4 className="text-sm font-semibold text-foreground">
          Connected integrations
        </h4>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Toggle integrations">
            <ChevronsUpDown />
          </Button>
        </CollapsibleTrigger>
      </div>

      <div className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-soft">
        GitHub Actions
      </div>

      <CollapsibleContent className="space-y-2">
        {earlierIntegrations.map((integration) => (
          <div
            key={integration}
            className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-soft"
          >
            {integration}
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
