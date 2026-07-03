"use client";

import * as React from "react";
import { Search, Share2, Sun, Moon } from "lucide-react";
import { useTheme } from "next-themes";

import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cn } from "@/lib/utils";

interface DashboardHeaderProps {
  section: string;
}

const team = [
  { initials: "MJ", color: "bg-chart-1" },
  { initials: "CF", color: "bg-chart-2" },
  { initials: "GH", color: "bg-chart-3" },
  { initials: "LF", color: "bg-chart-5" },
];

export function DashboardHeader({ section }: DashboardHeaderProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-4 backdrop-blur-md">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-5" />

      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem className="hidden sm:block">
            <BreadcrumbLink href="/dashboard">Workspace</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden sm:block" />
          <BreadcrumbItem>
            <BreadcrumbPage>{section}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="ml-auto flex items-center gap-2">
        <div className="relative hidden md:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search for anything…"
            className="h-9 w-56 rounded-full pl-9"
          />
        </div>

        {/* Invite avatars */}
        <div className="hidden items-center sm:flex">
          <div className="flex -space-x-2">
            {team.map((m) => (
              <Avatar
                key={m.initials}
                className="size-8 border-2 border-background"
              >
                <AvatarFallback className={cn("text-[11px] text-white", m.color)}>
                  {m.initials}
                </AvatarFallback>
              </Avatar>
            ))}
            <div className="grid size-8 place-items-center rounded-full border-2 border-background bg-primary text-[11px] font-semibold text-primary-foreground">
              +2
            </div>
          </div>
        </div>

        <Button variant="outline" size="sm" className="hidden sm:inline-flex">
          <Share2 className="size-4" />
          Share
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Toggle theme"
          onClick={() =>
            setTheme(resolvedTheme === "dark" ? "light" : "dark")
          }
        >
          {mounted && resolvedTheme === "dark" ? (
            <Moon className="size-4" />
          ) : (
            <Sun className="size-4" />
          )}
        </Button>
      </div>
    </header>
  );
}
