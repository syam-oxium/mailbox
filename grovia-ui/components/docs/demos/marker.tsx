"use client";

import { Marker } from "@/components/ui/marker";

type MarkerColor = "success" | "warning" | "destructive" | "sky" | "violet";

const colors: ReadonlyArray<{ color: MarkerColor; label: string }> = [
  { color: "success", label: "Operational" },
  { color: "warning", label: "Degraded" },
  { color: "destructive", label: "Outage" },
  { color: "sky", label: "Scheduled" },
  { color: "violet", label: "Maintenance" },
];

export default function MarkerDemo() {
  return (
    <div className="flex w-full max-w-md flex-col gap-6 rounded-lg border bg-card p-6">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">Dots</h3>
        <div className="flex items-center gap-3">
          {colors.map(({ color, label }) => (
            <Marker
              key={color}
              variant="dot"
              color={color}
              aria-label={label}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">Pills</h3>
        <div className="flex flex-wrap items-center gap-2">
          {colors.map(({ color, label }) => (
            <Marker key={color} variant="pill" color={color} label={label} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">Pins</h3>
        <div className="flex flex-wrap items-center gap-4">
          {colors.map(({ color, label }) => (
            <Marker key={color} variant="pin" color={color} label={label} />
          ))}
        </div>
      </section>
    </div>
  );
}
