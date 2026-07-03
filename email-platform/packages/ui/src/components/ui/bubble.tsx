import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

const bubbleVariants = cva(
  "inline-block w-fit max-w-[80%] px-4 py-2.5 text-sm leading-relaxed break-words shadow-soft",
  {
    variants: {
      variant: {
        sent: "bg-primary text-primary-foreground rounded-2xl rounded-br-md",
        received: "bg-secondary text-foreground rounded-2xl rounded-bl-md",
        highlight: "bg-highlight text-highlight-foreground rounded-2xl",
        outline: "border border-border bg-card text-foreground rounded-2xl",
      },
    },
    defaultVariants: {
      variant: "received",
    },
  }
);

export interface BubbleProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof bubbleVariants> {
  asChild?: boolean;
}

const Bubble = React.forwardRef<HTMLDivElement, BubbleProps>(
  ({ className, variant, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "div";
    return (
      <Comp
        ref={ref}
        className={cn(bubbleVariants({ variant, className }))}
        {...props}
      />
    );
  }
);
Bubble.displayName = "Bubble";

export { Bubble, bubbleVariants };
