import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/90",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        outline: "border-border text-foreground",
        // Grovia signature soft-yellow pill ("TEAM MANAGEMENT")
        highlight:
          "border-transparent bg-highlight text-highlight-foreground",
        // Soft pastel status tones — AA-compliant text in light AND dark mode
        success:
          "border-transparent bg-success/15 text-[hsl(152_64%_23%)] dark:bg-success/25 dark:text-[hsl(150_52%_66%)]",
        warning:
          "border-transparent bg-warning/20 text-[hsl(30_92%_27%)] dark:bg-warning/25 dark:text-[hsl(38_94%_62%)]",
        destructive:
          "border-transparent bg-destructive/15 text-[hsl(2_74%_39%)] dark:bg-destructive/30 dark:text-[hsl(2_84%_74%)]",
        sky: "border-transparent bg-chart-2/30 text-[hsl(202_84%_27%)] dark:bg-chart-2/25 dark:text-[hsl(200_78%_72%)]",
        rose: "border-transparent bg-chart-3/30 text-[hsl(345_74%_35%)] dark:bg-chart-3/25 dark:text-[hsl(345_88%_77%)]",
        violet:
          "border-transparent bg-chart-5/25 text-[hsl(262_58%_41%)] dark:bg-chart-5/25 dark:text-[hsl(262_78%_78%)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {
  asChild?: boolean;
}

const Badge = React.forwardRef<HTMLDivElement, BadgeProps>(
  ({ className, variant, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "div";
    return (
      <Comp
        className={cn(badgeVariants({ variant }), className)}
        ref={ref}
        {...props}
      />
    );
  }
);
Badge.displayName = "Badge";

export { Badge, badgeVariants };
