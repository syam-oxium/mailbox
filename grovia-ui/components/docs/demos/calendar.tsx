"use client";

import * as React from "react";

import { Calendar } from "@/components/ui/calendar";

export default function CalendarDemo() {
  const [selected, setSelected] = React.useState<Date | undefined>(new Date());

  const formatted = selected
    ? selected.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "No date selected";

  return (
    <div className="flex flex-col items-center gap-4">
      <Calendar
        mode="single"
        selected={selected}
        onSelect={setSelected}
        className="rounded-2xl border bg-card shadow-sm"
      />
      <p className="text-sm text-muted-foreground">
        Selected: <span className="font-medium text-foreground">{formatted}</span>
      </p>
    </div>
  );
}
