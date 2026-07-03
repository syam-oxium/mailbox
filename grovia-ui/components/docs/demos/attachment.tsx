"use client";

import * as React from "react";
import { FileText, ImageIcon, Sheet } from "lucide-react";

import {
  Attachment,
  AttachmentContent,
  AttachmentIcon,
  AttachmentName,
  AttachmentRemove,
  AttachmentSize,
} from "@/components/ui/attachment";

interface AttachmentItem {
  id: string;
  name: string;
  size: string;
  icon: React.ReactNode;
}

const INITIAL_ATTACHMENTS: ReadonlyArray<AttachmentItem> = [
  {
    id: "report",
    name: "Q3-financial-report.pdf",
    size: "2.4 MB",
    icon: <FileText />,
  },
  {
    id: "mockup",
    name: "landing-page-mockup.png",
    size: "1.1 MB",
    icon: <ImageIcon />,
  },
  {
    id: "budget",
    name: "marketing-budget.xlsx",
    size: "684 KB",
    icon: <Sheet />,
  },
];

export default function AttachmentDemo() {
  const [attachments, setAttachments] = React.useState<
    ReadonlyArray<AttachmentItem>
  >(INITIAL_ATTACHMENTS);

  const handleRemove = (id: string): void => {
    setAttachments((current) => current.filter((item) => item.id !== id));
  };

  const handleReset = (): void => {
    setAttachments(INITIAL_ATTACHMENTS);
  };

  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      {attachments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center">
          <p className="text-sm text-muted-foreground">No attachments left.</p>
          <button
            type="button"
            onClick={handleReset}
            className="mt-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Restore files
          </button>
        </div>
      ) : (
        attachments.map((item) => (
          <Attachment key={item.id}>
            <AttachmentIcon>{item.icon}</AttachmentIcon>
            <AttachmentContent>
              <AttachmentName>{item.name}</AttachmentName>
              <AttachmentSize>{item.size}</AttachmentSize>
            </AttachmentContent>
            <AttachmentRemove onClick={() => handleRemove(item.id)} />
          </Attachment>
        ))
      )}
    </div>
  );
}
