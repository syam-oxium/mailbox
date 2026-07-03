"use client";

import * as React from "react";
import { Search, Send, Phone, Video, MoreVertical, Paperclip, Smile } from "lucide-react";

import { DashboardHeader } from "@/components/app/dashboard-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

type ChatMessage = {
  id: string;
  author: "me" | "them";
  text: string;
  time: string;
};

interface Conversation {
  id: string;
  name: string;
  initials: string;
  color: string;
  preview: string;
  time: string;
  unread: number;
  online: boolean;
  role: string;
  messages: ChatMessage[];
}

const conversations: Conversation[] = [
  {
    id: "mara",
    name: "Mara Jensen",
    initials: "MJ",
    color: "bg-chart-1",
    preview: "Sounds great — I'll push the new mockups by EOD 🙌",
    time: "2m",
    unread: 3,
    online: true,
    role: "Product Designer",
    messages: [
      { id: "m1", author: "them", text: "Hey! Did you get a chance to look at the dashboard revamp?", time: "9:41 AM" },
      { id: "m2", author: "me", text: "Yes — the warm palette looks fantastic. Love where it's heading.", time: "9:43 AM" },
      { id: "m3", author: "them", text: "Perfect. I tweaked the spacing on the kanban cards too.", time: "9:44 AM" },
      { id: "m4", author: "me", text: "Can you bump the card radius slightly? Feels a touch sharp on mobile.", time: "9:46 AM" },
      { id: "m5", author: "them", text: "Sounds great — I'll push the new mockups by EOD 🙌", time: "9:48 AM" },
    ],
  },
  {
    id: "carlos",
    name: "Carlos Ferreira",
    initials: "CF",
    color: "bg-chart-2",
    preview: "The staging deploy passed all checks ✅",
    time: "18m",
    unread: 0,
    online: true,
    role: "Backend Engineer",
    messages: [
      { id: "m1", author: "them", text: "Migration ran clean on staging.", time: "8:55 AM" },
      { id: "m2", author: "me", text: "Nice. Any drift on the seed data?", time: "8:57 AM" },
      { id: "m3", author: "them", text: "The staging deploy passed all checks ✅", time: "9:02 AM" },
    ],
  },
  {
    id: "grace",
    name: "Grace Holloway",
    initials: "GH",
    color: "bg-chart-3",
    preview: "Let's sync at 3 about the Q3 roadmap.",
    time: "1h",
    unread: 1,
    online: false,
    role: "Product Manager",
    messages: [
      { id: "m1", author: "them", text: "Roadmap draft is ready for review.", time: "Yesterday" },
      { id: "m2", author: "me", text: "Awesome, I'll add comments tonight.", time: "Yesterday" },
      { id: "m3", author: "them", text: "Let's sync at 3 about the Q3 roadmap.", time: "8:10 AM" },
    ],
  },
  {
    id: "leo",
    name: "Leo Fontaine",
    initials: "LF",
    color: "bg-chart-5",
    preview: "Shipped the rate-limiting middleware 🚀",
    time: "3h",
    unread: 0,
    online: false,
    role: "Platform Engineer",
    messages: [
      { id: "m1", author: "them", text: "Rate limiter is live on all endpoints.", time: "6:30 AM" },
      { id: "m2", author: "me", text: "Great work, thanks for turning that around fast.", time: "6:41 AM" },
      { id: "m3", author: "them", text: "Shipped the rate-limiting middleware 🚀", time: "6:42 AM" },
    ],
  },
  {
    id: "nina",
    name: "Nina Petrova",
    initials: "NP",
    color: "bg-chart-4",
    preview: "Customer feedback summary attached.",
    time: "Yesterday",
    unread: 0,
    online: true,
    role: "Customer Success",
    messages: [
      { id: "m1", author: "them", text: "Pulled together the NPS responses for May.", time: "Mon" },
      { id: "m2", author: "me", text: "Perfect — anything alarming?", time: "Mon" },
      { id: "m3", author: "them", text: "Customer feedback summary attached.", time: "Mon" },
    ],
  },
  {
    id: "design-team",
    name: "Design Guild",
    initials: "DG",
    color: "bg-chart-1",
    preview: "Aria: the new icon set is in Figma now",
    time: "Tue",
    unread: 5,
    online: false,
    role: "Group · 8 members",
    messages: [
      { id: "m1", author: "them", text: "Dropped the refreshed icon set in Figma.", time: "Tue" },
      { id: "m2", author: "me", text: "These look so much cleaner, nice job team.", time: "Tue" },
      { id: "m3", author: "them", text: "Aria: the new icon set is in Figma now", time: "Tue" },
    ],
  },
  {
    id: "omar",
    name: "Omar Haddad",
    initials: "OH",
    color: "bg-chart-2",
    preview: "Invoice for March is approved 👍",
    time: "Wed",
    unread: 0,
    online: false,
    role: "Finance",
    messages: [
      { id: "m1", author: "them", text: "Reviewing the March invoice now.", time: "Wed" },
      { id: "m2", author: "me", text: "Thanks Omar, let me know if anything's off.", time: "Wed" },
      { id: "m3", author: "them", text: "Invoice for March is approved 👍", time: "Wed" },
    ],
  },
];

export default function MessagesPage() {
  const [activeId, setActiveId] = React.useState<string>(conversations[0].id);
  const [query, setQuery] = React.useState<string>("");
  const [draft, setDraft] = React.useState<string>("");
  const [threads, setThreads] = React.useState<Record<string, ChatMessage[]>>(() =>
    Object.fromEntries(conversations.map((c) => [c.id, c.messages]))
  );

  const activeConversation =
    conversations.find((c) => c.id === activeId) ?? conversations[0];
  const activeMessages = threads[activeConversation.id] ?? [];

  const filtered = conversations.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q)
    );
  });

  const handleSend = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const newMessage: ChatMessage = {
      id: `${activeConversation.id}-${Date.now()}`,
      author: "me",
      text,
      time: "Now",
    };
    setThreads((prev) => ({
      ...prev,
      [activeConversation.id]: [...(prev[activeConversation.id] ?? []), newMessage],
    }));
    setDraft("");
  };

  return (
    <>
      <DashboardHeader section="Messages" />

      <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Messages
          </h1>
          <p className="text-sm text-muted-foreground">
            Stay in sync with your team and customers in one place.
          </p>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-6 md:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
          {/* Left pane — conversation list */}
          <section
            aria-label="Conversations"
            className="flex max-h-[640px] min-h-[420px] flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-card md:max-h-[calc(100vh-13rem)]"
          >
            <div className="flex flex-col gap-3 border-b border-border/60 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold tracking-tight text-foreground">
                  Inbox
                </h2>
                <Badge variant="highlight">9 new</Badge>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search conversations…"
                  className="h-10 rounded-full pl-9"
                  aria-label="Search conversations"
                />
              </div>
            </div>

            <ScrollArea className="flex-1">
              <ul className="flex flex-col gap-1 p-2">
                {filtered.map((c) => {
                  const isActive = c.id === activeConversation.id;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(c.id)}
                        aria-current={isActive ? "true" : undefined}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-lg p-2.5 text-left transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isActive ? "bg-accent" : "hover:bg-accent/60"
                        )}
                      >
                        <div className="relative shrink-0">
                          <Avatar className="size-11">
                            <AvatarFallback
                              className={cn("text-xs font-semibold text-white", c.color)}
                            >
                              {c.initials}
                            </AvatarFallback>
                          </Avatar>
                          {c.online && (
                            <span
                              className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-card bg-success"
                              aria-label="Online"
                            />
                          )}
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {c.name}
                            </span>
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {c.time}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs text-muted-foreground">
                              {c.preview}
                            </span>
                            {c.unread > 0 && (
                              <Badge
                                variant="highlight"
                                className="h-5 min-w-5 shrink-0 justify-center px-1.5"
                              >
                                {c.unread}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
                {filtered.length === 0 && (
                  <li className="px-3 py-8 text-center text-sm text-muted-foreground">
                    No conversations found.
                  </li>
                )}
              </ul>
            </ScrollArea>
          </section>

          {/* Right pane — active thread */}
          <section
            aria-label="Conversation"
            className="flex max-h-[640px] min-h-[480px] flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-card md:max-h-[calc(100vh-13rem)]"
          >
            {/* Thread header */}
            <header className="flex items-center justify-between gap-3 border-b border-border/60 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative shrink-0">
                  <Avatar className="size-10">
                    <AvatarFallback
                      className={cn(
                        "text-xs font-semibold text-white",
                        activeConversation.color
                      )}
                    >
                      {activeConversation.initials}
                    </AvatarFallback>
                  </Avatar>
                  {activeConversation.online && (
                    <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-card bg-success" />
                  )}
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {activeConversation.name}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {activeConversation.online ? (
                      <>
                        <span className="size-1.5 rounded-full bg-success" />
                        Active now
                      </>
                    ) : (
                      activeConversation.role
                    )}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Start voice call"
                  className="hidden sm:inline-flex"
                >
                  <Phone className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Start video call"
                  className="hidden sm:inline-flex"
                >
                  <Video className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Conversation options"
                >
                  <MoreVertical className="size-4" />
                </Button>
              </div>
            </header>

            {/* Messages */}
            <ScrollArea className="flex-1 bg-background/40">
              <div className="flex flex-col gap-3 p-4 sm:p-6">
                <div className="flex justify-center">
                  <Badge variant="secondary" className="font-medium">
                    Today
                  </Badge>
                </div>
                {activeMessages.map((m) => {
                  const isMine = m.author === "me";
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "flex w-full",
                        isMine ? "justify-end" : "justify-start"
                      )}
                    >
                      <div
                        className={cn(
                          "flex max-w-[80%] flex-col gap-1 sm:max-w-[70%]",
                          isMine ? "items-end" : "items-start"
                        )}
                      >
                        <div
                          className={cn(
                            "rounded-2xl px-4 py-2.5 text-sm shadow-soft",
                            isMine
                              ? "rounded-br-md bg-primary text-primary-foreground"
                              : "rounded-bl-md bg-secondary text-secondary-foreground"
                          )}
                        >
                          {m.text}
                        </div>
                        <span className="px-1 text-[11px] text-muted-foreground">
                          {m.time}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-border/60 p-3 sm:p-4"
            >
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Attach file"
                className="hidden sm:inline-flex"
              >
                <Paperclip className="size-4" />
              </Button>
              <div className="relative flex-1">
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${activeConversation.name.split(" ")[0]}…`}
                  className="h-11 rounded-full pr-10"
                  aria-label="Message input"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add emoji"
                  className="absolute right-1 top-1/2 -translate-y-1/2"
                >
                  <Smile className="size-4" />
                </Button>
              </div>
              <Button
                type="submit"
                size="icon"
                aria-label="Send message"
                disabled={!draft.trim()}
                className="shrink-0"
              >
                <Send className="size-4" />
              </Button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
