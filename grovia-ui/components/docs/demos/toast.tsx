"use client";

import { Button } from "@/components/ui/button";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";

export default function ToastDemo() {
  const { toast } = useToast();

  return (
    <Button
      variant="outline"
      onClick={() => {
        toast({
          title: "Deployment scheduled",
          description: "Grovia will ship your changes on Fri, Jul 3 at 9:00 AM.",
          action: (
            <ToastAction altText="Undo the scheduled deployment">
              Undo
            </ToastAction>
          ),
        });
      }}
    >
      Show toast
    </Button>
  );
}
