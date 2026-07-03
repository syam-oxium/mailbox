"use client";

import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export default function HoverCardDemo() {
  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className="rounded-md font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          @grovia_ui
        </button>
      </HoverCardTrigger>
      <HoverCardContent className="w-72">
        <div className="flex gap-3">
          <Avatar className="size-12">
            <AvatarImage
              src="https://github.com/vercel.png"
              alt="Grovia UI avatar"
            />
            <AvatarFallback>GU</AvatarFallback>
          </Avatar>
          <div className="space-y-1">
            <h4 className="text-sm font-semibold leading-none">Grovia UI</h4>
            <p className="text-sm text-muted-foreground">@grovia_ui</p>
            <p className="pt-1 text-sm text-foreground/80">
              Accessible, themeable components for the modern web. Built on
              Radix and Tailwind.
            </p>
            <p className="pt-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">2.4k</span>{" "}
              followers Joined March 2024
            </p>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
