"use client";

import * as React from "react";

import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { cn } from "@/lib/utils";

interface NavItem {
  title: string;
  href: string;
  description: string;
}

const products: readonly NavItem[] = [
  {
    title: "Analytics",
    href: "#analytics",
    description: "Track growth metrics and revenue in real time.",
  },
  {
    title: "Automations",
    href: "#automations",
    description: "Build workflows that run while you sleep.",
  },
  {
    title: "Inbox",
    href: "#inbox",
    description: "Unify every customer conversation in one place.",
  },
];

const resources: readonly NavItem[] = [
  {
    title: "Documentation",
    href: "#docs",
    description: "Guides and API references to get you shipping.",
  },
  {
    title: "Community",
    href: "#community",
    description: "Join thousands of builders sharing what works.",
  },
];

interface ListItemProps {
  item: NavItem;
}

function ListItem({ item }: ListItemProps) {
  return (
    <li>
      <NavigationMenuLink asChild>
        <a
          href={item.href}
          className={cn(
            "block select-none space-y-1 rounded-lg p-3 leading-none no-underline outline-none transition-colors",
            "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground"
          )}
        >
          <div className="text-sm font-semibold leading-none">
            {item.title}
          </div>
          <p className="line-clamp-2 text-sm leading-snug text-muted-foreground">
            {item.description}
          </p>
        </a>
      </NavigationMenuLink>
    </li>
  );
}

export default function NavigationMenuDemo() {
  return (
    <NavigationMenu>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Products</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-[min(360px,calc(100vw-2rem))] gap-1 p-2">
              {products.map((item) => (
                <ListItem key={item.href} item={item} />
              ))}
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuTrigger>Resources</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-[min(320px,calc(100vw-2rem))] gap-1 p-2">
              {resources.map((item) => (
                <ListItem key={item.href} item={item} />
              ))}
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuLink
            href="#pricing"
            className={navigationMenuTriggerStyle()}
          >
            Pricing
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  );
}
