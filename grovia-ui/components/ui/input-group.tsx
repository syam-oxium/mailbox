"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";

const inputGroupVariants = cva(
  // `flex-wrap` lets a full-width block addon (`align="block-start"`/`"block-end"`)
  // wrap onto its own row even in the default inline (row) container, so block
  // addons stack above/below the control without the consumer also having to set
  // `align="block"` on the root.
  // The container reflects the disabled state of any inner control via the native
  // `:disabled` pseudo-class AND the `data-disabled="true"` escape hatch.
  "relative flex w-full flex-wrap items-center rounded-[12px] border border-input bg-secondary/60 text-sm shadow-sm transition-colors focus-within:border-ring focus-within:bg-card focus-within:ring-2 focus-within:ring-ring/15 has-[textarea]:items-stretch has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[[data-disabled=true]]:cursor-not-allowed has-[[data-disabled=true]]:opacity-50",
  {
    variants: {
      align: {
        // Single inline content row (icon/text + control).
        // Pair with addon `align="inline-start"` / `"inline-end"`.
        inline: "items-center",
        // Block addons stacked above/below the control.
        // Pair with addon `align="block-start"` / `"block-end"`.
        block: "flex-col items-stretch",
      },
    },
    defaultVariants: {
      align: "inline",
    },
  }
);

export interface InputGroupProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof inputGroupVariants> {}

const InputGroup = React.forwardRef<HTMLDivElement, InputGroupProps>(
  ({ className, align, ...props }, ref) => (
    <div
      ref={ref}
      role="group"
      data-slot="input-group"
      className={cn(inputGroupVariants({ align, className }))}
      {...props}
    />
  )
);
InputGroup.displayName = "InputGroup";

const InputGroupInput = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<"input">
>(({ className, type, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    data-slot="input-group-input"
    className={cn(
      "flex h-11 w-full flex-1 border-0 bg-transparent px-3 text-sm text-foreground outline-none",
      "placeholder:text-muted-foreground/80",
      "focus-visible:outline-none focus-visible:ring-0",
      "disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
InputGroupInput.displayName = "InputGroupInput";

const InputGroupTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    data-slot="input-group-textarea"
    className={cn(
      "flex min-h-[80px] w-full flex-1 resize-none border-0 bg-transparent px-3 py-2.5 text-sm text-foreground outline-none",
      "placeholder:text-muted-foreground/80",
      "focus-visible:outline-none focus-visible:ring-0",
      "disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
InputGroupTextarea.displayName = "InputGroupTextarea";

/**
 * Addon placement. The axis must match the root `InputGroup` `align`:
 * - `inline-start` / `inline-end` sit beside the control. Use with the default
 *   root `align="inline"`.
 * - `block-start` / `block-end` form a full-width bar above/below the control.
 *   These are self-sufficient in the default container thanks to `flex-wrap`,
 *   and also work with root `align="block"`.
 *
 * Mixing the two axes (e.g. inline addons inside `align="block"`) produces an
 * incoherent layout — keep the addon axis consistent with the root `align`.
 */
const inputGroupAddonVariants = cva(
  "flex select-none items-center gap-2 px-3 text-muted-foreground [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      align: {
        "inline-start": "order-first pr-1",
        "inline-end": "order-last pl-1",
        "block-start":
          "order-first w-full justify-start border-b border-border/60 px-3 py-2",
        "block-end":
          "order-last w-full justify-start border-t border-border/60 px-3 py-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  }
);

export interface InputGroupAddonProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof inputGroupAddonVariants> {}

const InputGroupAddon = React.forwardRef<HTMLDivElement, InputGroupAddonProps>(
  ({ className, align, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="input-group-addon"
      data-align={align ?? "inline-start"}
      className={cn(inputGroupAddonVariants({ align, className }))}
      {...props}
    />
  )
);
InputGroupAddon.displayName = "InputGroupAddon";

export interface InputGroupButtonProps extends Omit<ButtonProps, "size"> {
  /**
   * `icon-sm` renders only an SVG glyph and has no visible text, so an
   * `aria-label` (or an `sr-only` text child) is REQUIRED for screen readers
   * (WCAG 4.1.2). A dev-only warning is logged if it is missing.
   */
  size?: "sm" | "icon-sm";
}

const InputGroupButton = React.forwardRef<
  HTMLButtonElement,
  InputGroupButtonProps
>(({ className, variant = "ghost", size = "sm", ...props }, ref) => {
  if (process.env.NODE_ENV !== "production" && size === "icon-sm") {
    const hasAccessibleName =
      Boolean(props["aria-label"]) ||
      Boolean(props["aria-labelledby"]) ||
      Boolean(props.title) ||
      typeof props.children === "string" ||
      (Array.isArray(props.children) &&
        props.children.some((child) => typeof child === "string"));

    if (!hasAccessibleName) {
      // eslint-disable-next-line no-console
      console.warn(
        'InputGroupButton: `size="icon-sm"` is icon-only and needs an accessible name. ' +
          "Provide an `aria-label` (or an `sr-only` text child) for WCAG 4.1.2."
      );
    }
  }

  return (
    <Button
      ref={ref}
      data-slot="input-group-button"
      variant={variant}
      size={size}
      className={cn("shrink-0", className)}
      {...props}
    />
  );
});
InputGroupButton.displayName = "InputGroupButton";

const InputGroupText = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement>
>(({ className, ...props }, ref) => (
  <span
    ref={ref}
    data-slot="input-group-text"
    className={cn(
      "inline-flex items-center gap-1.5 text-sm text-muted-foreground",
      className
    )}
    {...props}
  />
));
InputGroupText.displayName = "InputGroupText";

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
  inputGroupVariants,
  inputGroupAddonVariants,
};
