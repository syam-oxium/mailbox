"use client";

import * as React from "react";
import {
  Calendar,
  CreditCard,
  LifeBuoy,
  Settings,
  Smile,
  User,
} from "lucide-react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";

export default function CommandDemo() {
  const [lastAction, setLastAction] = React.useState<string>("Calendar");

  return (
    <div className="flex w-full max-w-md flex-col gap-3">
      <Command className="rounded-xl border border-border shadow-soft">
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Suggestions">
            <CommandItem
              value="calendar"
              onSelect={() => setLastAction("Calendar")}
            >
              <Calendar />
              <span>Calendar</span>
            </CommandItem>
            <CommandItem
              value="search-emoji"
              onSelect={() => setLastAction("Search Emoji")}
            >
              <Smile />
              <span>Search Emoji</span>
            </CommandItem>
            <CommandItem
              value="support"
              onSelect={() => setLastAction("Support")}
            >
              <LifeBuoy />
              <span>Support</span>
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Settings">
            <CommandItem
              value="profile"
              onSelect={() => setLastAction("Profile")}
            >
              <User />
              <span>Profile</span>
              <CommandShortcut>⌘P</CommandShortcut>
            </CommandItem>
            <CommandItem
              value="billing"
              onSelect={() => setLastAction("Billing")}
            >
              <CreditCard />
              <span>Billing</span>
              <CommandShortcut>⌘B</CommandShortcut>
            </CommandItem>
            <CommandItem
              value="settings"
              onSelect={() => setLastAction("Settings")}
            >
              <Settings />
              <span>Settings</span>
              <CommandShortcut>⌘S</CommandShortcut>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
      <p className="text-center text-sm text-muted-foreground">
        Selected:{" "}
        <span className="font-medium text-foreground">{lastAction}</span>
      </p>
    </div>
  );
}
