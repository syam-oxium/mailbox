"use client";

import * as React from "react";

import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

export default function LabelDemo() {
  const [accepted, setAccepted] = React.useState(true);

  return (
    <div className="flex items-center gap-3">
      <Checkbox
        id="newsletter"
        checked={accepted}
        onCheckedChange={(value) => setAccepted(value === true)}
      />
      <Label htmlFor="newsletter">Subscribe to the weekly newsletter</Label>
    </div>
  );
}
