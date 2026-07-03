"use client";

import { Kbd, KbdGroup } from "@/components/ui/kbd";

interface Shortcut {
  label: string;
  keys: string[];
}

const shortcuts: Shortcut[] = [
  { label: "Open command menu", keys: ["⌘", "K"] },
  { label: "Copy selection", keys: ["Ctrl", "C"] },
  { label: "Save changes", keys: ["⌘", "S"] },
];

export default function KbdDemo() {
  return (
    <div className="w-full max-w-sm rounded-lg border border-border bg-card p-4 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold text-foreground">
        Keyboard shortcuts
      </h3>
      <ul className="space-y-2.5">
        {shortcuts.map((shortcut) => (
          <li
            key={shortcut.label}
            className="flex items-center justify-between gap-4"
          >
            <span className="text-sm text-muted-foreground">
              {shortcut.label}
            </span>
            <KbdGroup>
              {shortcut.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </KbdGroup>
          </li>
        ))}
      </ul>
    </div>
  );
}
