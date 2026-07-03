"use client";

import * as React from "react";
import { format } from "date-fns";

import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";

export default function DatePickerDemo() {
  const [date, setDate] = React.useState<Date | undefined>();

  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <Label htmlFor="checkin-date">Check-in date</Label>
      <DatePicker
        id="checkin-date"
        value={date}
        onChange={setDate}
        placeholder="Select a date"
      />
      <p className="text-sm text-muted-foreground">
        {date
          ? `Arriving on ${format(date, "EEEE, MMMM d, yyyy")}.`
          : "Choose the day you plan to arrive."}
      </p>
    </div>
  );
}
