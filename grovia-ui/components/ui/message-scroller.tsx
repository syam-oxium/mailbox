"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface MessageScrollerProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Distance in pixels from the bottom within which the viewport is still
   * considered "at the bottom". Controls when auto-scroll engages and when the
   * floating jump button is hidden.
   */
  bottomThreshold?: number;
  /**
   * Called whenever the "is the user parked at the bottom" state changes.
   * Useful for syncing external UI (e.g. an unread-messages indicator) or
   * deciding whether to trigger a programmatic scroll after an async load.
   */
  onAtBottomChange?: (atBottom: boolean) => void;
}

/**
 * MessageScrollerViewport
 *
 * The scrollable region of a {@link MessageScroller}. Exposed separately so
 * consumers can target it for layout/styling, mirroring shadcn's compositional
 * primitive pattern. Uses the `.scrollbar-soft` utility for the Grovia scrollbar.
 */
const MessageScrollerViewport = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, children, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "scrollbar-soft min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain",
      className
    )}
    {...props}
  >
    {children}
  </div>
));
MessageScrollerViewport.displayName = "MessageScrollerViewport";

/**
 * MessageScroller
 *
 * An auto-scroll-to-bottom message list container. Whenever its `children`
 * change it scrolls the viewport to the bottom — unless the user has manually
 * scrolled up, in which case a floating "scroll to bottom" button is shown
 * instead so new messages never yank the view away.
 */
const MessageScroller = React.forwardRef<HTMLDivElement, MessageScrollerProps>(
  (
    { className, children, bottomThreshold = 64, onAtBottomChange, ...props },
    ref
  ) => {
    const viewportRef = React.useRef<HTMLDivElement | null>(null);
    const [isAtBottom, setIsAtBottom] = React.useState(true);
    // Snapshot of whether the user was at the bottom BEFORE the latest children
    // were committed. The auto-scroll effect runs after the DOM has grown, so
    // re-measuring there would see the just-added content and (wrongly) decide
    // the user had scrolled up. We gate on this pre-update value instead.
    const wasAtBottomRef = React.useRef(true);

    const isViewportAtBottom = React.useCallback(
      (el: HTMLDivElement): boolean => {
        const distanceFromBottom =
          el.scrollHeight - el.scrollTop - el.clientHeight;
        return distanceFromBottom <= bottomThreshold;
      },
      [bottomThreshold]
    );

    const scrollToBottom = React.useCallback(
      (behavior: ScrollBehavior = "smooth") => {
        const el = viewportRef.current;
        if (!el) return;
        el.scrollTo({ top: el.scrollHeight, behavior });
      },
      []
    );

    // Track whether the user is parked at the bottom.
    const handleScroll = React.useCallback(() => {
      const el = viewportRef.current;
      if (!el) return;
      const atBottom = isViewportAtBottom(el);
      wasAtBottomRef.current = atBottom;
      setIsAtBottom(atBottom);
    }, [isViewportAtBottom]);

    // Notify consumers whenever the at-bottom state changes.
    React.useEffect(() => {
      onAtBottomChange?.(isAtBottom);
    }, [isAtBottom, onAtBottomChange]);

    // Auto-scroll to the bottom when children change, but only if the user was
    // already at (or near) the bottom BEFORE the new content rendered. Measuring
    // here (post-commit) would mistake the freshly added message height for the
    // user having scrolled up, so we rely on the captured pre-update value.
    React.useEffect(() => {
      if (wasAtBottomRef.current) {
        scrollToBottom("smooth");
      }
      // We intentionally depend on `children` so new messages trigger this.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [children, scrollToBottom]);

    // Jump to the bottom instantly on first mount. Measure on the next frame so
    // the programmatic scroll has settled and the layout is established before
    // we read the position (avoids a stale at-bottom reading on first paint).
    React.useEffect(() => {
      scrollToBottom("auto");
      const frame = requestAnimationFrame(() => handleScroll());
      return () => cancelAnimationFrame(frame);
    }, [scrollToBottom, handleScroll]);

    const handleJumpClick = React.useCallback(() => {
      scrollToBottom("smooth");
      wasAtBottomRef.current = true;
      setIsAtBottom(true);
    }, [scrollToBottom]);

    return (
      <div
        ref={ref}
        className={cn("relative flex min-h-0 flex-col", className)}
        {...props}
      >
        <MessageScrollerViewport ref={viewportRef} onScroll={handleScroll}>
          {children}
        </MessageScrollerViewport>

        <div
          aria-hidden={isAtBottom}
          className={cn(
            "pointer-events-none absolute bottom-4 right-4 z-10 transition-all duration-200",
            isAtBottom
              ? "translate-y-1 scale-95 opacity-0"
              : "pointer-events-auto translate-y-0 scale-100 opacity-100"
          )}
        >
          <Button
            type="button"
            variant="default"
            size="icon"
            tabIndex={isAtBottom ? -1 : 0}
            onClick={handleJumpClick}
            className="size-10 shadow-float"
            aria-label="Scroll to latest messages"
          >
            <ChevronDown className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    );
  }
);
MessageScroller.displayName = "MessageScroller";

export { MessageScroller, MessageScrollerViewport };
