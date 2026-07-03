"use client";

import * as React from "react";
import { SendHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageScroller } from "@/components/ui/message-scroller";

interface ChatMessage {
  id: string;
  author: "you" | "ava";
  text: string;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  { id: "m1", author: "ava", text: "Hey! Welcome to Grovia support. How can I help today?" },
  { id: "m2", author: "you", text: "I'm trying to wire up the auto-scroll chat list." },
  { id: "m3", author: "ava", text: "Nice — MessageScroller handles that for you automatically." },
  { id: "m4", author: "you", text: "Even when new messages come in while I'm reading?" },
  {
    id: "m5",
    author: "ava",
    text: "Exactly. If you scroll up, it pauses and shows a jump-to-bottom button instead.",
  },
];

const AVA_REPLIES = [
  "Got it — sending that over now.",
  "Makes sense! Anything else I can help with?",
  "Great question. The viewport stays put until you scroll back down.",
  "Done. Let me know if you'd like the code snippet too.",
];

export default function MessageScrollerDemo() {
  const [messages, setMessages] = React.useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [draft, setDraft] = React.useState("");
  const replyIndexRef = React.useRef(0);

  const handleSend = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const text = draft.trim();
      if (!text) return;

      const userMessage: ChatMessage = {
        id: `you-${Date.now()}`,
        author: "you",
        text,
      };
      setMessages((prev) => [...prev, userMessage]);
      setDraft("");

      const reply = AVA_REPLIES[replyIndexRef.current % AVA_REPLIES.length];
      replyIndexRef.current += 1;

      window.setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          { id: `ava-${Date.now()}`, author: "ava", text: reply },
        ]);
      }, 600);
    },
    [draft]
  );

  return (
    <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border bg-card shadow-soft">
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
          AV
        </span>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-foreground">Ava from Grovia</p>
          <p className="text-xs text-muted-foreground">Usually replies instantly</p>
        </div>
      </div>

      <MessageScroller className="h-72 px-4 py-4">
        <div className="flex flex-col gap-3">
          {messages.map((message) => {
            const isYou = message.author === "you";
            return (
              <div
                key={message.id}
                className={cn("flex", isYou ? "justify-end" : "justify-start")}
              >
                <p
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm",
                    isYou
                      ? "rounded-br-sm bg-primary text-primary-foreground"
                      : "rounded-bl-sm bg-secondary text-secondary-foreground"
                  )}
                >
                  {message.text}
                </p>
              </div>
            );
          })}
        </div>
      </MessageScroller>

      <form onSubmit={handleSend} className="flex items-center gap-2 border-t p-3">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Type a message…"
          aria-label="Message"
        />
        <Button type="submit" size="icon" disabled={draft.trim().length === 0}>
          <SendHorizontal className="size-5" aria-hidden="true" />
          <span className="sr-only">Send message</span>
        </Button>
      </form>
    </div>
  );
}
