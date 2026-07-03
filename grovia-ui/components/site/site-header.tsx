"use client";

import * as React from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ArrowRight, Menu, Moon, Sparkles, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";

interface NavLink {
  label: string;
  href: string;
}

const NAV_LINKS: readonly NavLink[] = [
  { label: "Docs", href: "/docs" },
  { label: "Components", href: "/components" },
  { label: "Dashboard", href: "/dashboard" },
  { label: "Pricing", href: "#pricing" },
] as const;

function GroviaWordmark({ className }: { className?: string }) {
  return (
    <Link
      href="#"
      aria-label="Grovia home"
      className={cn(
        "flex items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className
      )}
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-pill">
        <Sparkles className="size-4" aria-hidden="true" />
      </span>
      <span className="text-lg font-semibold tracking-tight text-foreground">
        Grovia
      </span>
    </Link>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Toggle theme"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="rounded-full text-muted-foreground hover:text-foreground"
    >
      {mounted && isDark ? (
        <Moon className="size-4" aria-hidden="true" />
      ) : (
        <Sun className="size-4" aria-hidden="true" />
      )}
    </Button>
  );
}

function ContactCta({ className }: { className?: string }) {
  return (
    <Button asChild size="default" className={cn("pr-2", className)}>
      <Link href="#contact">
        <span>Contact us</span>
        <span className="flex size-7 items-center justify-center rounded-full bg-primary-foreground text-primary">
          <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </Link>
    </Button>
  );
}

export function SiteHeader() {
  const [open, setOpen] = React.useState(false);

  return (
    <header className="sticky top-0 z-50 w-full">
      <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:pt-6">
        <nav
          aria-label="Primary"
          className="flex items-center justify-between gap-2 rounded-full border border-border/60 bg-card/95 px-3 py-2 text-card-foreground shadow-float backdrop-blur-sm sm:px-4"
        >
          <GroviaWordmark className="shrink-0 pl-1" />

          {/* Desktop nav links */}
          <ul className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop right cluster */}
          <div className="hidden items-center gap-2 lg:flex">
            <ThemeToggle />
            <ContactCta />
          </div>

          {/* Mobile right cluster */}
          <div className="flex items-center gap-1 lg:hidden">
            <ThemeToggle />
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Open menu"
                  className="rounded-full text-foreground"
                >
                  <Menu className="size-5" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                className="w-full max-w-xs border-l border-border/70 bg-card p-0"
              >
                <div className="flex h-full flex-col">
                  <div className="flex items-center justify-between px-6 pt-6">
                    <GroviaWordmark />
                  </div>

                  <ul className="mt-8 flex flex-col gap-1 px-4">
                    {NAV_LINKS.map((link) => (
                      <li key={link.href}>
                        <SheetClose asChild>
                          <Link
                            href={link.href}
                            className="flex items-center rounded-lg px-4 py-3 text-base font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {link.label}
                          </Link>
                        </SheetClose>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto border-t border-border/60 p-6">
                    <SheetClose asChild>
                      <ContactCta className="w-full justify-between" />
                    </SheetClose>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </nav>
      </div>
    </header>
  );
}
