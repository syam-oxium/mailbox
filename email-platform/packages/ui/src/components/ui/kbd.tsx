import * as React from "react";
import { Slot } from "@radix-ui/react-slot";

import { cn } from "../../lib/utils";

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {
  asChild?: boolean;
}

const Kbd = React.forwardRef<HTMLElement, KbdProps>(
  ({ className, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "kbd";
    return (
      <Comp
        ref={ref}
        className={cn(
          "inline-flex h-5 min-w-5 items-center justify-center gap-1 rounded-md border border-border bg-muted px-1.5 text-[11px] font-medium font-mono text-[hsl(35_6%_33%)] dark:text-muted-foreground shadow-sm select-none",
          className
        )}
        {...props}
      />
    );
  }
);
Kbd.displayName = "Kbd";

export interface KbdGroupProps extends React.HTMLAttributes<HTMLElement> {
  asChild?: boolean;
}

const KbdGroup = React.forwardRef<HTMLSpanElement, KbdGroupProps>(
  ({ className, asChild = false, role = "group", ...props }, ref) => {
    const Comp = asChild ? Slot : "span";
    return (
      <Comp
        ref={ref}
        role={role}
        className={cn("inline-flex items-center gap-1", className)}
        {...props}
      />
    );
  }
);
KbdGroup.displayName = "KbdGroup";

export { Kbd, KbdGroup };
