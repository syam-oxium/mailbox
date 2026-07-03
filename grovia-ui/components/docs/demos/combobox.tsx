"use client";

import * as React from "react";

import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";

const frameworks: ComboboxOption[] = [
  { label: "Next.js", value: "nextjs" },
  { label: "Remix", value: "remix" },
  { label: "Astro", value: "astro" },
  { label: "SvelteKit", value: "sveltekit" },
  { label: "Nuxt", value: "nuxt" },
];

export default function ComboboxDemo() {
  const [value, setValue] = React.useState<string>("nextjs");

  const selected = frameworks.find((framework) => framework.value === value);

  return (
    <div className="w-full max-w-xs space-y-2">
      <Label htmlFor="framework">Framework</Label>
      <Combobox
        id="framework"
        options={frameworks}
        value={value}
        onValueChange={setValue}
        placeholder="Select a framework..."
        searchPlaceholder="Search frameworks..."
        emptyText="No framework found."
      />
      <p className="text-sm text-muted-foreground">
        {selected
          ? `You picked ${selected.label}.`
          : "No framework selected yet."}
      </p>
    </div>
  );
}
