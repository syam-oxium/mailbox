"use client";

import * as React from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export default function CheckboxDemo() {
  const [accepted, setAccepted] = React.useState(true);

  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id="accept-terms"
        checked={accepted}
        onCheckedChange={(value) => setAccepted(value === true)}
      />
      <div className="grid gap-1.5 leading-none">
        <Label htmlFor="accept-terms">Accept terms and conditions</Label>
        <p className="text-sm text-muted-foreground">
          You agree to our Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  );
}
