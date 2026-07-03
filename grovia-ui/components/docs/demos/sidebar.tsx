"use client";

import * as React from "react";
import {
  Calendar,
  Home,
  Inbox,
  LifeBuoy,
  Search,
  Settings,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";

interface NavItem {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}

const mainNav: readonly NavItem[] = [
  { title: "Dashboard", icon: Home },
  { title: "Inbox", icon: Inbox },
  { title: "Calendar", icon: Calendar },
  { title: "Search", icon: Search },
];

const supportNav: readonly NavItem[] = [
  { title: "Settings", icon: Settings },
  { title: "Support", icon: LifeBuoy },
];

export default function SidebarDemo() {
  const [active, setActive] = React.useState<string>("Dashboard");

  return (
    <div className="w-full max-w-2xl overflow-hidden rounded-xl border bg-card">
      <SidebarProvider className="min-h-0">
        <div className="flex h-[420px] w-full">
          <Sidebar collapsible="none" className="border-r">
            <SidebarHeader>
              <div className="flex items-center gap-2 px-2 py-1.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-highlight font-semibold text-highlight-foreground">
                  G
                </div>
                <div className="flex flex-col leading-tight">
                  <span className="text-sm font-semibold">Grovia</span>
                  <span className="text-xs text-muted-foreground">
                    Workspace
                  </span>
                </div>
              </div>
            </SidebarHeader>
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupLabel>Platform</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {mainNav.map((item) => (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          isActive={active === item.title}
                          onClick={() => setActive(item.title)}
                        >
                          <item.icon className="size-4" />
                          <span>{item.title}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
              <SidebarGroup>
                <SidebarGroupLabel>Account</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {supportNav.map((item) => (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          isActive={active === item.title}
                          onClick={() => setActive(item.title)}
                        >
                          <item.icon className="size-4" />
                          <span>{item.title}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>
          </Sidebar>
          <SidebarInset className="min-h-0 flex-1">
            <header className="flex h-14 items-center gap-2 border-b px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-1 h-4" />
              <h2 className="text-sm font-medium">{active}</h2>
            </header>
            <div className="flex-1 p-6">
              <p className="text-sm text-muted-foreground">
                You are viewing the{" "}
                <span className="font-medium text-foreground">{active}</span>{" "}
                section. Select an item from the sidebar to switch views.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border bg-background p-4">
                  <p className="text-xs text-muted-foreground">Active items</p>
                  <p className="mt-1 text-2xl font-semibold">128</p>
                </div>
                <div className="rounded-lg border bg-background p-4">
                  <p className="text-xs text-muted-foreground">This week</p>
                  <p className="mt-1 text-2xl font-semibold">+12%</p>
                </div>
              </div>
            </div>
          </SidebarInset>
        </div>
      </SidebarProvider>
    </div>
  );
}
