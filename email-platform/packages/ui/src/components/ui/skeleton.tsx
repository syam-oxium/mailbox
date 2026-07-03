import * as React from "react";

import { cn } from "../../lib/utils";

const Skeleton = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      // Fill carries enough contrast on BOTH the page background and an
      // elevated card surface, in light AND dark mode (cf. badge.tsx tones).
      "animate-pulse rounded-md bg-[hsl(40_14%_82%)] dark:bg-[hsl(30_6%_22%)]",
      className
    )}
    {...props}
  />
));
Skeleton.displayName = "Skeleton";

export { Skeleton };
