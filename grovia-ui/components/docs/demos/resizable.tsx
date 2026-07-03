"use client";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";

export default function ResizableDemo() {
  return (
    <div className="w-full max-w-md">
      <ResizablePanelGroup
        direction="horizontal"
        className="h-48 rounded-lg border border-border shadow-soft"
      >
        <ResizablePanel defaultSize={40} minSize={20}>
          <div className="flex h-full flex-col gap-1 p-4">
            <span className="text-sm font-medium text-foreground">Inbox</span>
            <span className="text-xs text-muted-foreground">12 unread</span>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={60} minSize={30}>
          <div className="flex h-full flex-col gap-1 p-4">
            <span className="text-sm font-medium text-foreground">
              Quarterly review notes
            </span>
            <span className="text-xs text-muted-foreground">
              Drag the handle to resize this preview pane.
            </span>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
