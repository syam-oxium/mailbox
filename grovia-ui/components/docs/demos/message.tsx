"use client";

import * as React from "react";

import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageHeader,
  MessageName,
  MessageTime,
} from "@/components/ui/message";
import { Bubble } from "@/components/ui/bubble";

interface ChatTurn {
  id: number;
  role: "user" | "assistant";
  name: string;
  time: string;
  fallback: string;
  text: string;
}

const conversation: ChatTurn[] = [
  {
    id: 1,
    role: "user",
    name: "You",
    time: "9:41 AM",
    fallback: "YOU",
    text: "Can you summarize the Grovia design principles in one sentence?",
  },
  {
    id: 2,
    role: "assistant",
    name: "Grovia",
    time: "9:41 AM",
    fallback: "GR",
    text: "Grovia favors calm contrast, generous spacing, and accessible defaults so interfaces feel effortless.",
  },
  {
    id: 3,
    role: "user",
    name: "You",
    time: "9:42 AM",
    fallback: "YOU",
    text: "Perfect — that's exactly what I needed. Thanks!",
  },
];

export default function MessageDemo() {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {conversation.map((turn) => (
        <Message key={turn.id} role={turn.role}>
          <MessageAvatar fallback={turn.fallback} alt={turn.name} />
          <MessageContent role={turn.role}>
            <MessageHeader>
              <MessageName>{turn.name}</MessageName>
              <MessageTime>{turn.time}</MessageTime>
            </MessageHeader>
            <Bubble variant={turn.role === "user" ? "sent" : "received"}>
              {turn.text}
            </Bubble>
          </MessageContent>
        </Message>
      ))}
    </div>
  );
}
