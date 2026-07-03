"use client";

import * as React from "react";
import { FileText, ImageIcon, FileArchive, Send } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Bubble } from "@/components/ui/bubble";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageHeader,
  MessageName,
  MessageTime,
} from "@/components/ui/message";
import { MessageScroller } from "@/components/ui/message-scroller";
import {
  Attachment,
  AttachmentContent,
  AttachmentIcon,
  AttachmentName,
  AttachmentRemove,
  AttachmentSize,
} from "@/components/ui/attachment";

type ChatRole = "user" | "assistant";

interface ChatMessage {
  id: string;
  role: ChatRole;
  name: string;
  time: string;
  text: string;
}

interface AttachmentItem {
  id: string;
  name: string;
  size: string;
  icon: React.ReactNode;
}

function formatNow(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const INITIAL_ATTACHMENTS: ReadonlyArray<AttachmentItem> = [
  {
    id: "att-1",
    name: "project-brief.pdf",
    size: "248 KB",
    icon: <FileText aria-hidden="true" />,
  },
  {
    id: "att-2",
    name: "mockup-hero.png",
    size: "1.2 MB",
    icon: <ImageIcon aria-hidden="true" />,
  },
  {
    id: "att-3",
    name: "assets-bundle.zip",
    size: "8.6 MB",
    icon: <FileArchive aria-hidden="true" />,
  },
];

const INITIAL_CHAT: ReadonlyArray<ChatMessage> = [
  {
    id: "m-1",
    role: "assistant",
    name: "Grovia AI",
    time: "09:41",
    text: "Hey! I can help draft your launch announcement. What's the vibe?",
  },
  {
    id: "m-2",
    role: "user",
    name: "You",
    time: "09:42",
    text: "Warm and confident — but keep it short.",
  },
  {
    id: "m-3",
    role: "assistant",
    name: "Grovia AI",
    time: "09:42",
    text: "On it. Here's a first pass you can tweak before we ship.",
  },
];

function BubbleDemo() {
  return (
    <div className="flex flex-col gap-3">
      <Bubble variant="received">This is a received bubble.</Bubble>
      <Bubble variant="sent" className="self-end">
        And this one is sent.
      </Bubble>
      <Bubble variant="highlight">A soft-yellow highlight bubble.</Bubble>
      <Bubble variant="outline">A quiet outline bubble.</Bubble>
    </div>
  );
}

function MessageDemo() {
  return (
    <div className="flex flex-col gap-5">
      <Message role="assistant">
        <MessageAvatar fallback="AI" />
        <MessageContent role="assistant">
          <MessageHeader>
            <MessageName>Grovia AI</MessageName>
            <MessageTime>09:41</MessageTime>
          </MessageHeader>
          <Bubble variant="received">
            Welcome back — want me to pick up where we left off?
          </Bubble>
        </MessageContent>
      </Message>

      <Message role="user">
        <MessageAvatar fallback="YO" />
        <MessageContent role="user">
          <MessageHeader>
            <MessageName>You</MessageName>
            <MessageTime>09:42</MessageTime>
          </MessageHeader>
          <Bubble variant="sent">Yes please, continue the draft.</Bubble>
        </MessageContent>
      </Message>

      <Message role="assistant">
        <MessageAvatar fallback="AI" />
        <MessageContent role="assistant">
          <MessageHeader>
            <MessageName>Grovia AI</MessageName>
            <MessageTime>09:42</MessageTime>
          </MessageHeader>
          <Bubble variant="received">Done — scroll down to review it.</Bubble>
        </MessageContent>
      </Message>
    </div>
  );
}

function AttachmentDemo() {
  const [items, setItems] =
    React.useState<ReadonlyArray<AttachmentItem>>(INITIAL_ATTACHMENTS);

  const removeItem = React.useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No attachments left. They&apos;re all removed.
        </p>
      ) : (
        items.map((item) => (
          <Attachment key={item.id} className="w-full">
            <AttachmentIcon>{item.icon}</AttachmentIcon>
            <AttachmentContent>
              <AttachmentName>{item.name}</AttachmentName>
              <AttachmentSize>{item.size}</AttachmentSize>
            </AttachmentContent>
            <AttachmentRemove
              onClick={() => removeItem(item.id)}
              aria-label={`Remove ${item.name}`}
            />
          </Attachment>
        ))
      )}
    </div>
  );
}

function MiniChatDemo() {
  const [messages, setMessages] =
    React.useState<ReadonlyArray<ChatMessage>>(INITIAL_CHAT);
  const [draft, setDraft] = React.useState("");

  const handleSubmit = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const text = draft.trim();
      if (!text) return;
      setMessages((current) => [
        ...current,
        {
          id: `m-${Date.now()}`,
          role: "user",
          name: "You",
          time: formatNow(),
          text,
        },
      ]);
      setDraft("");
    },
    [draft]
  );

  return (
    <div className="flex h-80 flex-col gap-3">
      <MessageScroller className="flex-1 rounded-xl border border-border/60 bg-secondary/30 p-4">
        <div className="flex flex-col gap-5">
          {messages.map((message) => (
            <Message key={message.id} role={message.role}>
              <MessageAvatar
                fallback={message.role === "user" ? "YO" : "AI"}
              />
              <MessageContent role={message.role}>
                <MessageHeader>
                  <MessageName>{message.name}</MessageName>
                  <MessageTime>{message.time}</MessageTime>
                </MessageHeader>
                <Bubble
                  variant={message.role === "user" ? "sent" : "received"}
                >
                  {message.text}
                </Bubble>
              </MessageContent>
            </Message>
          ))}
        </div>
      </MessageScroller>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Type a message…"
          aria-label="Message"
          className="flex-1"
        />
        <Button
          type="submit"
          size="icon"
          disabled={draft.trim().length === 0}
          aria-label="Send message"
        >
          <Send aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}

interface ShowcaseCardProps {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}

function ShowcaseCard({
  title,
  description,
  children,
  className,
}: ShowcaseCardProps) {
  return (
    <Card className={cn("rounded-xl shadow-card", className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function ChatShowcase() {
  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Badge variant="highlight" className="w-fit uppercase tracking-wide">
          Chat &amp; AI Elements
        </Badge>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Conversational building blocks
        </h2>
        <p className="max-w-2xl text-muted-foreground">
          Bubbles, messages, attachments, and an auto-scrolling thread — the
          pieces you compose into AI chat and messaging surfaces.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <ShowcaseCard
          title="Bubble"
          description="Four message bubble variants for any sender."
        >
          <BubbleDemo />
        </ShowcaseCard>

        <ShowcaseCard
          title="Message"
          description="Avatar, header, and bubble rows by role."
        >
          <MessageDemo />
        </ShowcaseCard>

        <ShowcaseCard
          title="Attachment"
          description="File chips with a working remove action."
        >
          <AttachmentDemo />
        </ShowcaseCard>

        <ShowcaseCard
          title="MessageScroller"
          description="A live thread that auto-scrolls on send."
          className="md:col-span-2 xl:col-span-3"
        >
          <MiniChatDemo />
        </ShowcaseCard>
      </div>
    </section>
  );
}
