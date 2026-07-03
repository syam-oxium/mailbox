"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

type MessageRole = "user" | "assistant";

/**
 * Shares the message `role` from <Message> down to its subcomponents
 * (<MessageContent>, <MessageAvatar>) so role only has to be declared once.
 */
const MessageContext = React.createContext<MessageRole>("assistant");

function useMessageRole(): MessageRole {
  return React.useContext(MessageContext);
}

const messageVariants = cva("flex w-full gap-3", {
  variants: {
    role: {
      user: "flex-row-reverse text-right",
      assistant: "flex-row text-left",
    },
  },
  defaultVariants: {
    role: "assistant",
  },
});

export interface MessageProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "role">,
    VariantProps<typeof messageVariants> {}

const Message = React.forwardRef<HTMLDivElement, MessageProps>(
  ({ className, role, ...props }, ref) => {
    const resolvedRole: MessageRole = role ?? "assistant";
    return (
      <MessageContext.Provider value={resolvedRole}>
        <div
          ref={ref}
          data-role={resolvedRole}
          className={cn(messageVariants({ role }), className)}
          {...props}
        />
      </MessageContext.Provider>
    );
  }
);
Message.displayName = "Message";

const MessageAvatar = React.forwardRef<
  React.ElementRef<typeof Avatar>,
  React.ComponentPropsWithoutRef<typeof Avatar> & {
    src?: string;
    alt?: string;
    fallback?: React.ReactNode;
  }
>(({ className, src, alt, fallback, children, ...props }, ref) => {
  // Ensure a meaningful avatar image never renders without alt text.
  // Prefer an explicit alt, fall back to a string `fallback` label,
  // and only use "" (decorative) as a last resort.
  const resolvedAlt =
    alt ?? (typeof fallback === "string" ? fallback : "");
  return (
    <Avatar ref={ref} className={cn("size-8", className)} {...props}>
      {children ?? (
        <>
          {src ? <AvatarImage src={src} alt={resolvedAlt} /> : null}
          <AvatarFallback>{fallback}</AvatarFallback>
        </>
      )}
    </Avatar>
  );
});
MessageAvatar.displayName = "MessageAvatar";

const MessageContent = React.forwardRef<
  HTMLDivElement,
  Omit<React.HTMLAttributes<HTMLDivElement>, "role"> & {
    role?: MessageRole;
  }
>(({ className, role, ...props }, ref) => {
  const contextRole = useMessageRole();
  // Explicit `role` prop overrides; otherwise inherit from <Message>.
  const resolvedRole = role ?? contextRole;
  return (
    <div
      ref={ref}
      className={cn(
        "flex max-w-[80%] flex-col gap-1",
        resolvedRole === "user" && "items-end",
        className
      )}
      {...props}
    />
  );
});
MessageContent.displayName = "MessageContent";

const MessageHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex items-center gap-2", className)}
    {...props}
  />
));
MessageHeader.displayName = "MessageHeader";

const MessageName = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement>
>(({ className, ...props }, ref) => (
  <span
    ref={ref}
    className={cn("text-xs font-semibold text-foreground", className)}
    {...props}
  />
));
MessageName.displayName = "MessageName";

const MessageTime = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement>
>(({ className, ...props }, ref) => (
  <span
    ref={ref}
    className={cn("text-xs text-muted-foreground", className)}
    {...props}
  />
));
MessageTime.displayName = "MessageTime";

export {
  Message,
  MessageAvatar,
  MessageContent,
  MessageHeader,
  MessageName,
  MessageTime,
  messageVariants,
};
