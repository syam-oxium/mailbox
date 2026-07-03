"use client";

import * as React from "react";
import {
  ArrowRight,
  Bell,
  Calendar,
  CreditCard,
  LayoutGrid,
  LifeBuoy,
  Link2,
  Mail,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from "@/components/ui/menubar";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ShowcaseCardProps {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}

function ShowcaseCard({
  title,
  description,
  children,
  className,
}: ShowcaseCardProps) {
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader className="space-y-1.5">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto flex flex-wrap items-center gap-3">
        {children}
      </CardContent>
    </Card>
  );
}

function GetStartedButton() {
  return (
    <Button className="pr-1.5">
      Get started
      <span className="ml-1 flex size-7 items-center justify-center rounded-full bg-primary-foreground text-primary">
        <ArrowRight className="size-4" />
      </span>
    </Button>
  );
}

export function OverlaysShowcase() {
  const [bookmarked, setBookmarked] = React.useState(true);
  const [showActivity, setShowActivity] = React.useState(false);
  const [team, setTeam] = React.useState("design");
  const [statusBar, setStatusBar] = React.useState(true);
  const [commandOpen, setCommandOpen] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <TooltipProvider delayDuration={150}>
      <section className="w-full bg-background px-5 py-20 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-6xl">
          <header className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-highlight px-3.5 py-1.5 text-xs font-semibold text-highlight-foreground">
              <Sparkles className="size-3.5" />
              Overlays &amp; menus
            </span>
            <h2 className="mt-5 text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              Every layer, beautifully composed
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-pretty text-base text-muted-foreground sm:text-lg">
              Dialogs, sheets, menus and command palettes — each one wired with
              Radix primitives and dressed in the warm Grovia system. Open any
              of them below.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <GetStartedButton />
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-medium text-muted-foreground shadow-soft transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Search className="size-4" />
                Quick search
                <kbd className="ml-1 inline-flex items-center gap-0.5 rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                  <span className="text-xs">⌘</span>K
                </kbd>
              </button>
            </div>
          </header>

          <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {/* Dialog */}
            <ShowcaseCard
              title="Dialog"
              description="A focused modal for short, contained tasks."
            >
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    Open dialog
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Edit your profile</DialogTitle>
                    <DialogDescription>
                      Update the details teammates see across the workspace.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3 py-2">
                    <Field label="Display name" defaultValue="Ada Lovelace" />
                    <Field label="Email" defaultValue="ada@grovia.dev" />
                  </div>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="ghost" size="sm">
                        Cancel
                      </Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button size="sm">Save changes</Button>
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </ShowcaseCard>

            {/* AlertDialog */}
            <ShowcaseCard
              title="Alert dialog"
              description="Confirm a destructive or irreversible action."
            >
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Trash2 className="size-4" />
                    Delete project
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this project?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently removes the project and all of its
                      boards. This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep project</AlertDialogCancel>
                    <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </ShowcaseCard>

            {/* Sheet (all sides) */}
            <ShowcaseCard
              title="Sheet"
              description="Slide-in panel anchored to any edge."
            >
              {(["right", "left", "top", "bottom"] as const).map((side) => (
                <Sheet key={side}>
                  <SheetTrigger asChild>
                    <Button variant="secondary" size="sm" className="capitalize">
                      {side}
                    </Button>
                  </SheetTrigger>
                  <SheetContent side={side}>
                    <SheetHeader>
                      <SheetTitle className="capitalize">
                        {side} sheet
                      </SheetTitle>
                      <SheetDescription>
                        Sheets glide in from the {side} edge with a soft float
                        shadow.
                      </SheetDescription>
                    </SheetHeader>
                    <div className="grid gap-3 py-6">
                      <Field label="Workspace" defaultValue="Grovia HQ" />
                      <Field label="Visibility" defaultValue="Team only" />
                    </div>
                    <SheetFooter>
                      <SheetClose asChild>
                        <Button size="sm">Save</Button>
                      </SheetClose>
                    </SheetFooter>
                  </SheetContent>
                </Sheet>
              ))}
            </ShowcaseCard>

            {/* Drawer */}
            <ShowcaseCard
              title="Drawer"
              description="Bottom-anchored panel, great on mobile."
            >
              <Drawer>
                <DrawerTrigger asChild>
                  <Button variant="outline" size="sm">
                    <PanelLeft className="size-4" />
                    Open drawer
                  </Button>
                </DrawerTrigger>
                <DrawerContent>
                  <div className="mx-auto w-full max-w-md">
                    <DrawerHeader>
                      <DrawerTitle>Invite teammates</DrawerTitle>
                      <DrawerDescription>
                        Send an invite link to bring people into the workspace.
                      </DrawerDescription>
                    </DrawerHeader>
                    <div className="px-4">
                      <Field label="Email" defaultValue="teammate@grovia.dev" />
                    </div>
                    <DrawerFooter>
                      <Button size="sm">Send invite</Button>
                      <DrawerClose asChild>
                        <Button variant="ghost" size="sm">
                          Cancel
                        </Button>
                      </DrawerClose>
                    </DrawerFooter>
                  </div>
                </DrawerContent>
              </Drawer>
            </ShowcaseCard>

            {/* Popover */}
            <ShowcaseCard
              title="Popover"
              description="Rich floating content tied to a trigger."
            >
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Settings className="size-4" />
                    Dimensions
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-72">
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        Layout
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Set width and height for the selected block.
                      </p>
                    </div>
                    <Field label="Width" defaultValue="640px" />
                    <Field label="Height" defaultValue="auto" />
                  </div>
                </PopoverContent>
              </Popover>
            </ShowcaseCard>

            {/* HoverCard */}
            <ShowcaseCard
              title="Hover card"
              description="Preview details on hover, no click needed."
            >
              <HoverCard>
                <HoverCardTrigger asChild>
                  <Button variant="link" size="sm" className="px-0">
                    @grovia
                  </Button>
                </HoverCardTrigger>
                <HoverCardContent className="w-72">
                  <div className="flex gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-chart-1 text-sm font-semibold text-foreground">
                      G
                    </span>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        Grovia UI
                      </p>
                      <p className="text-xs text-muted-foreground">
                        A warm, accessible component library built on Radix and
                        Tailwind.
                      </p>
                      <div className="flex items-center gap-1 pt-1 text-xs text-muted-foreground">
                        <Calendar className="size-3.5" />
                        Joined June 2026
                      </div>
                    </div>
                  </div>
                </HoverCardContent>
              </HoverCard>
            </ShowcaseCard>

            {/* Tooltip */}
            <ShowcaseCard
              title="Tooltip"
              description="A small dark label on hover or focus."
            >
              {[
                { icon: Plus, label: "New item" },
                { icon: Bell, label: "Notifications" },
                { icon: LifeBuoy, label: "Help & support" },
              ].map(({ icon: Icon, label }) => (
                <Tooltip key={label}>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="icon-sm" aria-label={label}>
                      <Icon className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{label}</TooltipContent>
                </Tooltip>
              ))}
            </ShowcaseCard>

            {/* DropdownMenu */}
            <ShowcaseCard
              title="Dropdown menu"
              description="Actions, checkboxes, radios and submenus."
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <User className="size-4" />
                    Account
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-60">
                  <DropdownMenuLabel>My account</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem>
                    <User className="size-4" />
                    Profile
                    <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <CreditCard className="size-4" />
                    Billing
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={showActivity}
                    onCheckedChange={setShowActivity}
                  >
                    Show activity
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Team</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={team} onValueChange={setTeam}>
                    <DropdownMenuRadioItem value="design">
                      Design
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="engineering">
                      Engineering
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <Mail className="size-4" />
                      Invite people
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      <DropdownMenuItem>
                        <Mail className="size-4" />
                        Email invite
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        <Link2 className="size-4" />
                        Copy link
                      </DropdownMenuItem>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                </DropdownMenuContent>
              </DropdownMenu>
            </ShowcaseCard>

            {/* ContextMenu */}
            <ShowcaseCard
              title="Context menu"
              description="Right-click the surface to reveal actions."
            >
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <div className="flex h-24 w-full select-none items-center justify-center rounded-[12px] border border-dashed border-input bg-secondary/60 text-sm text-muted-foreground">
                    Right-click here
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-56">
                  <ContextMenuLabel>Quick actions</ContextMenuLabel>
                  <ContextMenuSeparator />
                  <ContextMenuItem>
                    <Plus className="size-4" />
                    New block
                    <ContextMenuShortcut>⌘N</ContextMenuShortcut>
                  </ContextMenuItem>
                  <ContextMenuItem>
                    <Link2 className="size-4" />
                    Copy link
                  </ContextMenuItem>
                  <ContextMenuCheckboxItem
                    checked={bookmarked}
                    onCheckedChange={setBookmarked}
                  >
                    Bookmark
                  </ContextMenuCheckboxItem>
                  <ContextMenuSeparator />
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>
                      <Settings className="size-4" />
                      More tools
                    </ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      <ContextMenuItem>Duplicate</ContextMenuItem>
                      <ContextMenuItem>Move to…</ContextMenuItem>
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                </ContextMenuContent>
              </ContextMenu>
            </ShowcaseCard>

            {/* Menubar */}
            <ShowcaseCard
              title="Menubar"
              description="A persistent app-style command bar."
              className="sm:col-span-2 lg:col-span-1"
            >
              <Menubar>
                <MenubarMenu>
                  <MenubarTrigger>File</MenubarTrigger>
                  <MenubarContent>
                    <MenubarItem>
                      New file <MenubarShortcut>⌘N</MenubarShortcut>
                    </MenubarItem>
                    <MenubarItem>
                      New window <MenubarShortcut>⌘⇧N</MenubarShortcut>
                    </MenubarItem>
                    <MenubarSeparator />
                    <MenubarItem>
                      Print <MenubarShortcut>⌘P</MenubarShortcut>
                    </MenubarItem>
                  </MenubarContent>
                </MenubarMenu>
                <MenubarMenu>
                  <MenubarTrigger>View</MenubarTrigger>
                  <MenubarContent>
                    <MenubarCheckboxItem
                      checked={statusBar}
                      onCheckedChange={setStatusBar}
                    >
                      Status bar
                    </MenubarCheckboxItem>
                    <MenubarSeparator />
                    <MenubarItem>Toggle sidebar</MenubarItem>
                  </MenubarContent>
                </MenubarMenu>
              </Menubar>
            </ShowcaseCard>

            {/* Command (⌘K dialog) */}
            <ShowcaseCard
              title="Command palette"
              description="A ⌘K launcher for fast navigation."
            >
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCommandOpen(true)}
              >
                <Search className="size-4" />
                Open palette
                <kbd className="ml-1 inline-flex items-center rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                  ⌘K
                </kbd>
              </Button>
            </ShowcaseCard>

            {/* Tabs */}
            <ShowcaseCard
              title="Tabs"
              description="Switch between related views in place."
              className="sm:col-span-2"
            >
              <Tabs defaultValue="overview" className="w-full">
                <TabsList>
                  <TabsTrigger value="overview">
                    <LayoutGrid className="mr-1.5 size-4" />
                    Overview
                  </TabsTrigger>
                  <TabsTrigger value="activity">
                    <Bell className="mr-1.5 size-4" />
                    Activity
                  </TabsTrigger>
                  <TabsTrigger value="settings">
                    <Settings className="mr-1.5 size-4" />
                    Settings
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="mt-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: "Members", value: "248", tone: "bg-chart-1" },
                      { label: "Projects", value: "36", tone: "bg-chart-2" },
                      { label: "Tasks", value: "1.2k", tone: "bg-chart-3" },
                      { label: "Uptime", value: "99.9%", tone: "bg-chart-4" },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-lg border border-border/60 bg-card p-3 shadow-soft"
                      >
                        <span
                          className={cn(
                            "mb-2 block size-6 rounded-full",
                            stat.tone
                          )}
                        />
                        <p className="text-lg font-semibold text-foreground">
                          {stat.value}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {stat.label}
                        </p>
                      </div>
                    ))}
                  </div>
                </TabsContent>
                <TabsContent value="activity" className="mt-4">
                  <p className="text-sm text-muted-foreground">
                    Recent activity from your team will appear here, sorted by
                    most recent first.
                  </p>
                </TabsContent>
                <TabsContent value="settings" className="mt-4">
                  <p className="text-sm text-muted-foreground">
                    Manage workspace preferences, members and integrations.
                  </p>
                </TabsContent>
              </Tabs>
            </ShowcaseCard>
          </div>
        </div>

        <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
          <CommandInput placeholder="Type a command or search…" />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup heading="Suggestions">
              <CommandItem onSelect={() => setCommandOpen(false)}>
                <Calendar className="size-4" />
                Calendar
              </CommandItem>
              <CommandItem onSelect={() => setCommandOpen(false)}>
                <Search className="size-4" />
                Search projects
              </CommandItem>
              <CommandItem onSelect={() => setCommandOpen(false)}>
                <Sparkles className="size-4" />
                Ask Grovia AI
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Settings">
              <CommandItem onSelect={() => setCommandOpen(false)}>
                <User className="size-4" />
                Profile
                <CommandShortcut>⌘P</CommandShortcut>
              </CommandItem>
              <CommandItem onSelect={() => setCommandOpen(false)}>
                <CreditCard className="size-4" />
                Billing
                <CommandShortcut>⌘B</CommandShortcut>
              </CommandItem>
              <CommandItem onSelect={() => setCommandOpen(false)}>
                <Settings className="size-4" />
                Settings
                <CommandShortcut>⌘S</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </CommandDialog>
      </section>
    </TooltipProvider>
  );
}

interface FieldProps {
  label: string;
  defaultValue: string;
}

function Field({ label, defaultValue }: FieldProps) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <input
        defaultValue={defaultValue}
        className="flex h-10 w-full rounded-[12px] border border-input bg-secondary/60 px-3 text-sm text-foreground shadow-soft transition-colors placeholder:text-muted-foreground/70 focus:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      />
    </label>
  );
}
