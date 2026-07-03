"use client";

import * as React from "react";
import Link from "next/link";
import { Menu, Sparkles, PanelLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { DocsNav } from "@/components/docs/docs-sidebar";

/** Mobile-only top bar that opens the docs nav in a Sheet. */
export function DocsMobileBar() {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="sticky top-16 z-30 flex items-center gap-2 border-b border-border bg-background/85 px-4 py-2 backdrop-blur md:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <PanelLeft className="size-4" />
            Menu
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-80 bg-card p-4 pt-10">
          <Link href="/docs" className="mb-4 flex items-center gap-2 px-2">
            <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-4" />
            </span>
            <span className="font-semibold">Grovia Docs</span>
          </Link>
          <DocsNav onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <span className="text-sm font-medium text-muted-foreground">
        Documentation
      </span>
    </div>
  );
}
