import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

const alertVariants = cva(
  "relative w-full rounded-xl border border-border/60 bg-card p-4 text-card-foreground shadow-card [&>svg~*]:pl-7 [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:size-4 [&>svg]:text-foreground",
  {
    variants: {
      variant: {
        default: "[&_[data-slot=alert-description]]:text-muted-foreground",
        // AA-compliant darkened text in light AND dark mode (matches badge.tsx).
        // Icon + title carry the readable semantic hue; description inherits it.
        destructive:
          "border-destructive/40 text-[hsl(2_74%_39%)] [&>svg]:text-[hsl(2_74%_39%)] [&_[data-slot=alert-description]]:text-current/90 dark:text-[hsl(2_84%_74%)] dark:[&>svg]:text-[hsl(2_84%_74%)]",
        success:
          "border-success/40 text-[hsl(152_64%_23%)] [&>svg]:text-[hsl(152_64%_23%)] [&_[data-slot=alert-description]]:text-current/90 dark:text-[hsl(150_52%_66%)] dark:[&>svg]:text-[hsl(150_52%_66%)]",
        warning:
          "border-warning/40 text-[hsl(30_92%_27%)] [&>svg]:text-[hsl(30_92%_27%)] [&_[data-slot=alert-description]]:text-current/90 dark:text-[hsl(38_94%_62%)] dark:[&>svg]:text-[hsl(38_94%_62%)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div
    ref={ref}
    role="alert"
    className={cn(alertVariants({ variant }), className)}
    {...props}
  />
));
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn(
      "mb-1 font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
));
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    data-slot="alert-description"
    className={cn("text-sm [&_p]:leading-relaxed", className)}
    {...props}
  />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription };
