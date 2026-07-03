"use client";

import * as React from "react";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export default function TextareaDemo() {
  const [message, setMessage] = React.useState("");

  return (
    <div className="grid w-full max-w-sm gap-2">
      <Label htmlFor="feedback">Your feedback</Label>
      <Textarea
        id="feedback"
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Tell us what you think about Grovia UI..."
        rows={4}
      />
      <p className="text-xs text-muted-foreground">
        {message.length} character{message.length === 1 ? "" : "s"}
      </p>
    </div>
  );
}
