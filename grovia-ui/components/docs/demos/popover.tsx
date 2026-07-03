"use client";

import * as React from "react";

import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface DisplaySettings {
  displayName: string;
  width: string;
  maxHeight: string;
}

const DEFAULT_SETTINGS: DisplaySettings = {
  displayName: "Acme Workspace",
  width: "320",
  maxHeight: "480",
};

export default function PopoverDemo() {
  const [open, setOpen] = React.useState(false);
  const [settings, setSettings] = React.useState<DisplaySettings>(DEFAULT_SETTINGS);
  const [draft, setDraft] = React.useState<DisplaySettings>(DEFAULT_SETTINGS);

  function handleOpenChange(next: boolean) {
    if (next) {
      setDraft(settings);
    }
    setOpen(next);
  }

  function handleChange<K extends keyof DisplaySettings>(key: K, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSettings(draft);
    setOpen(false);
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button variant="outline">Display settings</Button>
        </PopoverTrigger>
        <PopoverContent align="center" className="w-80">
          <form onSubmit={handleSave} className="grid gap-4">
            <div className="space-y-1">
              <h4 className="text-sm font-semibold leading-none">Dimensions</h4>
              <p className="text-xs text-muted-foreground">
                Tune how the panel renders in your workspace.
              </p>
            </div>

            <div className="grid gap-3">
              <div className="grid grid-cols-3 items-center gap-3">
                <Label htmlFor="display-name">Name</Label>
                <Input
                  id="display-name"
                  value={draft.displayName}
                  onChange={(event) => handleChange("displayName", event.target.value)}
                  className="col-span-2 h-9"
                />
              </div>
              <div className="grid grid-cols-3 items-center gap-3">
                <Label htmlFor="display-width">Width</Label>
                <Input
                  id="display-width"
                  type="number"
                  value={draft.width}
                  onChange={(event) => handleChange("width", event.target.value)}
                  className="col-span-2 h-9"
                />
              </div>
              <div className="grid grid-cols-3 items-center gap-3">
                <Label htmlFor="display-height">Max height</Label>
                <Input
                  id="display-height"
                  type="number"
                  value={draft.maxHeight}
                  onChange={(event) => handleChange("maxHeight", event.target.value)}
                  className="col-span-2 h-9"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm">
                Save changes
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>

      <p className="text-xs text-muted-foreground">
        {settings.displayName} &middot; {settings.width}&times;{settings.maxHeight}
      </p>
    </div>
  );
}
