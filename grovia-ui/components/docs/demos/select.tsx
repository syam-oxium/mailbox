"use client";

import * as React from "react";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface TimezoneOption {
  value: string;
  label: string;
}

interface TimezoneRegion {
  region: string;
  zones: TimezoneOption[];
}

const TIMEZONE_REGIONS: TimezoneRegion[] = [
  {
    region: "North America",
    zones: [
      { value: "america/los_angeles", label: "Pacific Time (PT)" },
      { value: "america/denver", label: "Mountain Time (MT)" },
      { value: "america/new_york", label: "Eastern Time (ET)" },
    ],
  },
  {
    region: "Europe",
    zones: [
      { value: "europe/london", label: "London (GMT)" },
      { value: "europe/paris", label: "Central European (CET)" },
    ],
  },
  {
    region: "Asia Pacific",
    zones: [
      { value: "asia/kolkata", label: "India (IST)" },
      { value: "asia/tokyo", label: "Tokyo (JST)" },
    ],
  },
];

export default function SelectDemo() {
  const [timezone, setTimezone] = React.useState<string>("america/new_york");

  const selectedLabel = TIMEZONE_REGIONS.flatMap((group) => group.zones).find(
    (zone) => zone.value === timezone
  )?.label;

  return (
    <div className="w-full max-w-xs space-y-2">
      <Label htmlFor="timezone">Timezone</Label>
      <Select value={timezone} onValueChange={setTimezone}>
        <SelectTrigger id="timezone" aria-label="Select a timezone">
          <SelectValue placeholder="Select a timezone" />
        </SelectTrigger>
        <SelectContent>
          {TIMEZONE_REGIONS.map((group, index) => (
            <React.Fragment key={group.region}>
              {index > 0 ? <SelectSeparator /> : null}
              <SelectGroup>
                <SelectLabel>{group.region}</SelectLabel>
                {group.zones.map((zone) => (
                  <SelectItem key={zone.value} value={zone.value}>
                    {zone.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </React.Fragment>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        {selectedLabel
          ? `Schedules will display in ${selectedLabel}.`
          : "Choose the timezone for your schedules."}
      </p>
    </div>
  );
}
