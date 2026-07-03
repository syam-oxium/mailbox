"use client";

import { Bubble } from "@/components/ui/bubble";

export default function BubbleDemo() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <Bubble variant="received">
        Hey! Are we still on for the design review at 3?
      </Bubble>
      <Bubble variant="sent" className="self-end">
        Yep, I just pushed the latest Grovia components.
      </Bubble>
      <Bubble variant="highlight" className="self-center text-center">
        Reminder: review starts in 10 minutes
      </Bubble>
    </div>
  );
}
