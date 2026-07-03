"use client";

import * as React from "react";
import { Bell, CreditCard, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";

interface IntegrationItem {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}

const INTEGRATIONS: ReadonlyArray<IntegrationItem> = [
  {
    id: "billing",
    icon: <CreditCard />,
    title: "Billing & invoices",
    description: "Manage payment methods and download past invoices.",
  },
  {
    id: "team",
    icon: <Users />,
    title: "Team members",
    description: "Invite teammates and set their workspace permissions.",
  },
  {
    id: "notifications",
    icon: <Bell />,
    title: "Notifications",
    description: "Choose which product updates land in your inbox.",
  },
];

export default function ItemDemo() {
  const [connected, setConnected] = React.useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setConnected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <ItemGroup className="w-full max-w-md gap-2">
      {INTEGRATIONS.map((item) => {
        const isConnected = connected.has(item.id);
        return (
          <Item key={item.id} variant="outline">
            <ItemMedia variant="icon">{item.icon}</ItemMedia>
            <ItemContent>
              <ItemTitle>{item.title}</ItemTitle>
              <ItemDescription>{item.description}</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                size="sm"
                variant={isConnected ? "secondary" : "default"}
                onClick={() => toggle(item.id)}
              >
                {isConnected ? "Manage" : "Connect"}
              </Button>
            </ItemActions>
          </Item>
        );
      })}
    </ItemGroup>
  );
}
