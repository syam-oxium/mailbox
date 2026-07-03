"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export default function SonnerDemo() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Button
        variant="outline"
        onClick={() =>
          toast("Event scheduled", {
            description: "Friday, June 28 at 4:00 PM",
            action: {
              label: "Undo",
              onClick: () => toast("Scheduling undone"),
            },
          })
        }
      >
        Show toast
      </Button>
      <Button
        onClick={() =>
          toast.success("Profile saved", {
            description: "Your changes are now live.",
          })
        }
      >
        Show success
      </Button>
    </div>
  );
}
