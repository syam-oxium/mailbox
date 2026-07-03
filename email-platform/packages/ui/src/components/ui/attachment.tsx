import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";

import { cn } from "../../lib/utils";

const attachmentVariants = cva(
  "flex w-full items-center gap-3 rounded-lg border border-border bg-card text-card-foreground transition-colors",
  {
    variants: {
      variant: {
        default: "p-2.5 shadow-soft",
        compact: "p-1.5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface AttachmentProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof attachmentVariants> {}

const Attachment = React.forwardRef<HTMLDivElement, AttachmentProps>(
  ({ className, variant, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(attachmentVariants({ variant, className }))}
      {...props}
    />
  )
);
Attachment.displayName = "Attachment";

const AttachmentIcon = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    aria-hidden="true"
    className={cn(
      "grid size-9 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0",
      className
    )}
    {...props}
  />
));
AttachmentIcon.displayName = "AttachmentIcon";

const AttachmentContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex min-w-0 flex-1 flex-col", className)}
    {...props}
  />
));
AttachmentContent.displayName = "AttachmentContent";

const AttachmentName = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn(
      "truncate text-sm font-medium leading-tight text-foreground",
      className
    )}
    {...props}
  />
));
AttachmentName.displayName = "AttachmentName";

const AttachmentSize = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("truncate text-xs text-muted-foreground", className)}
    {...props}
  />
));
AttachmentSize.displayName = "AttachmentSize";

const AttachmentRemove = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, type, children, ...props }, ref) => (
  <button
    ref={ref}
    type={type ?? "button"}
    aria-label="Remove attachment"
    className={cn(
      "grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors",
      "hover:bg-accent hover:text-accent-foreground",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "disabled:pointer-events-none disabled:opacity-50",
      className
    )}
    {...props}
  >
    {children ?? <X className="size-4" aria-hidden="true" />}
  </button>
));
AttachmentRemove.displayName = "AttachmentRemove";

export {
  Attachment,
  AttachmentIcon,
  AttachmentContent,
  AttachmentName,
  AttachmentSize,
  AttachmentRemove,
  attachmentVariants,
};
