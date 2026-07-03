"use client";

import * as React from "react";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

const TIMEZONES = [
  { value: "pst", label: "Pacific Time (PST)" },
  { value: "mst", label: "Mountain Time (MST)" },
  { value: "cst", label: "Central Time (CST)" },
  { value: "est", label: "Eastern Time (EST)" },
  { value: "gmt", label: "Greenwich Mean Time (GMT)" },
  { value: "ist", label: "India Standard Time (IST)" },
] as const;

export default function NativeSelectDemo() {
  const [timezone, setTimezone] = React.useState<string>("est");

  const selected = TIMEZONES.find((tz) => tz.value === timezone);

  return (
    <div className="w-full max-w-xs space-y-2">
      <Label htmlFor="timezone">Timezone</Label>
      <NativeSelect
        id="timezone"
        value={timezone}
        onChange={(event) => setTimezone(event.target.value)}
      >
        {TIMEZONES.map((tz) => (
          <option key={tz.value} value={tz.value}>
            {tz.label}
          </option>
        ))}
      </NativeSelect>
      <p className="text-sm text-muted-foreground">
        Scheduling in {selected?.label ?? "your local time"}.
      </p>
    </div>
  );
}
