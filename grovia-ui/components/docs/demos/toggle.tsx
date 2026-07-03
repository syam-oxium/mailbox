"use client";

import * as React from "react";
import { Bold, Italic, Underline } from "lucide-react";

import { Toggle } from "@/components/ui/toggle";

export default function ToggleDemo() {
  const [bold, setBold] = React.useState(true);
  const [italic, setItalic] = React.useState(false);
  const [underline, setUnderline] = React.useState(false);

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6">
      <div className="flex items-center gap-2">
        <Toggle
          aria-label="Toggle bold"
          pressed={bold}
          onPressedChange={setBold}
        >
          <Bold />
        </Toggle>
        <Toggle
          aria-label="Toggle italic"
          variant="outline"
          pressed={italic}
          onPressedChange={setItalic}
        >
          <Italic />
        </Toggle>
        <Toggle
          aria-label="Toggle underline"
          variant="outline"
          pressed={underline}
          onPressedChange={setUnderline}
        >
          <Underline />
          Underline
        </Toggle>
      </div>

      <p
        className="text-center text-base text-muted-foreground"
        style={{
          fontWeight: bold ? 700 : 400,
          fontStyle: italic ? "italic" : "normal",
          textDecorationLine: underline ? "underline" : "none",
        }}
      >
        The quick brown fox jumps over the lazy dog.
      </p>
    </div>
  );
}
