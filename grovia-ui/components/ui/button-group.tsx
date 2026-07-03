import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";

type ButtonGroupSize = "sm" | "default" | "lg";

const buttonGroupVariants = cva(
  "isolate inline-flex w-fit items-stretch [&>*]:rounded-none [&>*]:focus-visible:relative [&>*]:focus-visible:z-10",
  {
    variants: {
      orientation: {
        horizontal:
          "flex-row [&>*:first-child]:rounded-l-full [&>*:last-child]:rounded-r-full [&>*:not(:first-child)]:-ml-px",
        vertical:
          "flex-col [&>*:first-child]:rounded-t-full [&>*:last-child]:rounded-b-full [&>*:not(:first-child)]:-mt-px",
      },
      size: {
        sm: "",
        default: "",
        lg: "",
      },
    },
    defaultVariants: {
      orientation: "horizontal",
      size: "default",
    },
  }
);

// Heights/padding mirror the Button size scale (button.tsx) so a ButtonGroupText
// addon visually aligns with the sibling Buttons it is grouped with.
const buttonGroupTextVariants = cva(
  "inline-flex items-center whitespace-nowrap border border-input bg-secondary font-medium text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        sm: "h-9 px-4 text-[13px] [&_svg]:size-4",
        default: "h-11 px-3 text-sm [&_svg]:size-4",
        lg: "h-12 px-5 text-base [&_svg]:size-5",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
);

const ButtonGroupSizeContext = React.createContext<ButtonGroupSize | undefined>(
  undefined
);

export interface ButtonGroupProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof buttonGroupVariants> {}

const ButtonGroup = React.forwardRef<HTMLDivElement, ButtonGroupProps>(
  ({ className, orientation, size, ...props }, ref) => (
    <ButtonGroupSizeContext.Provider value={size ?? undefined}>
      <div
        ref={ref}
        role="group"
        data-orientation={orientation ?? "horizontal"}
        className={cn(buttonGroupVariants({ orientation, size }), className)}
        {...props}
      />
    </ButtonGroupSizeContext.Provider>
  )
);
ButtonGroup.displayName = "ButtonGroup";

const ButtonGroupText = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    asChild?: boolean;
    size?: ButtonGroupSize;
  }
>(({ className, asChild = false, size, ...props }, ref) => {
  const Comp = asChild ? Slot : "div";
  const groupSize = React.useContext(ButtonGroupSizeContext);
  const resolvedSize = size ?? groupSize ?? "default";
  return (
    <Comp
      ref={ref}
      className={cn(buttonGroupTextVariants({ size: resolvedSize }), className)}
      {...props}
    />
  );
});
ButtonGroupText.displayName = "ButtonGroupText";

export interface ButtonGroupSeparatorProps
  extends React.ComponentPropsWithoutRef<typeof Separator> {}

const ButtonGroupSeparator = React.forwardRef<
  React.ElementRef<typeof Separator>,
  ButtonGroupSeparatorProps
>(({ className, orientation = "vertical", ...props }, ref) => (
  <Separator
    ref={ref}
    orientation={orientation}
    className={cn(
      "relative z-10 self-stretch bg-border",
      orientation === "vertical" ? "h-auto w-px" : "h-px w-auto",
      className
    )}
    {...props}
  />
));
ButtonGroupSeparator.displayName = "ButtonGroupSeparator";

export {
  ButtonGroup,
  ButtonGroupText,
  ButtonGroupSeparator,
  buttonGroupVariants,
  buttonGroupTextVariants,
};
