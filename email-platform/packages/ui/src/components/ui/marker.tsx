import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

/**
 * Marker — a status / annotation pin used in timelines, maps, and inline notes.
 *
 * Three visual forms:
 *  - `dot`  : a tiny solid circle.
 *  - `pill` : a tinted, rounded label with a leading solid dot.
 *  - `pin`  : a classic teardrop map pin with an inner white dot, optional label beside it.
 *
 * Each form is colored through the shared `color` variant, which maps to the
 * Grovia design tokens (default / primary / success / warning / destructive /
 * sky / violet / highlight).
 */
const markerVariants = cva("", {
  variants: {
    variant: {
      dot: "inline-block shrink-0 size-2.5 rounded-full",
      pill: "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
      pin: "relative inline-flex items-center",
    },
    color: {
      default: "",
      primary: "",
      success: "",
      warning: "",
      destructive: "",
      sky: "",
      violet: "",
      highlight: "",
    },
  },
  compoundVariants: [
    // dot — solid fill
    { variant: "dot", color: "default", class: "bg-muted-foreground" },
    { variant: "dot", color: "primary", class: "bg-primary" },
    { variant: "dot", color: "success", class: "bg-success" },
    { variant: "dot", color: "warning", class: "bg-warning" },
    { variant: "dot", color: "destructive", class: "bg-destructive" },
    { variant: "dot", color: "sky", class: "bg-chart-2" },
    { variant: "dot", color: "violet", class: "bg-chart-5" },
    { variant: "dot", color: "highlight", class: "bg-highlight-foreground" },
    // pill — tinted fill + matching text
    {
      variant: "pill",
      color: "default",
      class: "bg-muted text-muted-foreground",
    },
    { variant: "pill", color: "primary", class: "bg-primary/10 text-primary" },
    {
      variant: "pill",
      color: "success",
      class:
        "bg-success/15 text-[hsl(152_64%_23%)] dark:bg-success/25 dark:text-[hsl(150_52%_66%)]",
    },
    {
      variant: "pill",
      color: "warning",
      class:
        "bg-warning/20 text-[hsl(30_92%_27%)] dark:bg-warning/25 dark:text-[hsl(38_94%_62%)]",
    },
    {
      variant: "pill",
      color: "destructive",
      class:
        "bg-destructive/15 text-[hsl(2_74%_39%)] dark:bg-destructive/30 dark:text-[hsl(2_84%_74%)]",
    },
    {
      variant: "pill",
      color: "sky",
      class:
        "bg-chart-2/30 text-[hsl(202_84%_27%)] dark:bg-chart-2/25 dark:text-[hsl(200_78%_72%)]",
    },
    {
      variant: "pill",
      color: "violet",
      class:
        "bg-chart-5/25 text-[hsl(262_58%_41%)] dark:bg-chart-5/25 dark:text-[hsl(262_78%_78%)]",
    },
    {
      variant: "pill",
      color: "highlight",
      class: "bg-highlight text-highlight-foreground",
    },
  ],
  defaultVariants: {
    variant: "dot",
    color: "default",
  },
});

/** Solid-fill background classes used by the pill's leading dot and the pin body. */
const solidColor: Record<
  NonNullable<VariantProps<typeof markerVariants>["color"]>,
  string
> = {
  default: "bg-muted-foreground",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  sky: "bg-chart-2",
  violet: "bg-chart-5",
  highlight: "bg-highlight-foreground",
};

export interface MarkerProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color">,
    VariantProps<typeof markerVariants> {
  /** Optional accessible label. For `pill`/`pin` it renders as visible text. */
  label?: React.ReactNode;
}

const Marker = React.forwardRef<HTMLSpanElement, MarkerProps>(
  (
    {
      className,
      variant = "dot",
      color = "default",
      label,
      children,
      "aria-label": ariaLabel,
      ...props
    },
    ref
  ) => {
    const resolvedColor = color ?? "default";
    const content = label ?? children;

    if (variant === "pin") {
      return (
        <span
          ref={ref}
          className={cn(markerVariants({ variant, color }), "gap-2", className)}
          {...props}
        >
          <span
            aria-hidden="true"
            className={cn(
              "relative block size-6 rotate-45 rounded-full rounded-bl-none shadow-soft",
              solidColor[resolvedColor]
            )}
          >
            <span className="absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-card" />
          </span>
          {content != null ? (
            <span className="text-xs font-medium text-foreground">
              {content}
            </span>
          ) : ariaLabel ? (
            <span className="sr-only">{ariaLabel}</span>
          ) : null}
        </span>
      );
    }

    if (variant === "pill") {
      return (
        <span
          ref={ref}
          role={content == null && ariaLabel ? "img" : undefined}
          aria-label={content == null ? ariaLabel : undefined}
          className={cn(markerVariants({ variant, color }), className)}
          {...props}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              solidColor[resolvedColor]
            )}
          />
          {content != null ? <span>{content}</span> : null}
        </span>
      );
    }

    // dot
    return (
      <span
        ref={ref}
        role={ariaLabel ? "img" : undefined}
        aria-label={ariaLabel}
        className={cn(markerVariants({ variant, color }), className)}
        {...props}
      />
    );
  }
);
Marker.displayName = "Marker";

export { Marker, markerVariants };
