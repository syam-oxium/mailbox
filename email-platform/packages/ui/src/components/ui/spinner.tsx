import * as React from "react";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

const spinnerVariants = cva("animate-spin text-muted-foreground", {
  variants: {
    size: {
      sm: "size-3",
      default: "size-4",
      lg: "size-6",
      xl: "size-8",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

export interface SpinnerProps
  extends React.SVGAttributes<SVGSVGElement>,
    VariantProps<typeof spinnerVariants> {}

const Spinner = React.forwardRef<SVGSVGElement, SpinnerProps>(
  ({ className, size, "aria-label": ariaLabel = "Loading", ...props }, ref) => (
    <span role="status" className="inline-flex">
      <Loader2
        ref={ref}
        aria-hidden="true"
        className={cn(spinnerVariants({ size, className }))}
        {...props}
      />
      <span className="sr-only">{ariaLabel}</span>
    </span>
  )
);
Spinner.displayName = "Spinner";

export { Spinner, spinnerVariants };
