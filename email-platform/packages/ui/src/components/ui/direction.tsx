"use client";

import * as React from "react";
import { DirectionProvider as RadixDirectionProvider } from "@radix-ui/react-direction";
import { Slot } from "@radix-ui/react-slot";

import { cn } from "../../lib/utils";

export type Direction = "ltr" | "rtl";

const DirectionContext = React.createContext<Direction>("ltr");

export interface DirectionProviderProps
  extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * The reading direction applied to the context and the wrapper element.
   * @defaultValue "ltr"
   */
  dir?: Direction;
  /**
   * Merge the provider's props (including the `dir` attribute) onto the single
   * child element instead of rendering an extra wrapper `<div>`. Follows the
   * library's Slot/`asChild` convention (see `button.tsx`).
   * @defaultValue false
   */
  asChild?: boolean;
  children?: React.ReactNode;
}

const DirectionProvider = React.forwardRef<
  HTMLDivElement,
  DirectionProviderProps
>(({ dir = "ltr", asChild = false, className, children, ...props }, ref) => {
  const Comp = asChild ? Slot : "div";

  return (
    // Drive @radix-ui/react-direction so Radix primitives (Select, Tabs,
    // Slider, DropdownMenu, etc.) actually flip their RTL behavior.
    <RadixDirectionProvider dir={dir}>
      {/* Keep our own context for `useDirection` (back-compat). */}
      <DirectionContext.Provider value={dir}>
        <Comp ref={ref} dir={dir} className={cn(className)} {...props}>
          {children}
        </Comp>
      </DirectionContext.Provider>
    </RadixDirectionProvider>
  );
});
DirectionProvider.displayName = "DirectionProvider";

/**
 * Returns the current text direction from the nearest {@link DirectionProvider}.
 *
 * Matches Radix's `useDirection` signature: an optional `localDir` lets an
 * individual instance override the inherited direction, falling back to the
 * provider value and finally to "ltr".
 *
 * @param localDir - Optional per-instance direction override.
 */
function useDirection(localDir?: Direction): Direction {
  const globalDir = React.useContext(DirectionContext);
  return localDir ?? globalDir ?? "ltr";
}

export { DirectionProvider, useDirection };
