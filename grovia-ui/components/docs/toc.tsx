"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export interface TocItem {
  title: string;
  href: string;
}

export function Toc({ items }: { items: TocItem[] }) {
  const [active, setActive] = React.useState<string>("");

  React.useEffect(() => {
    const ids = items.map((i) => i.href.replace("#", ""));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActive(`#${entry.target.id}`);
            break;
          }
        }
      },
      { rootMargin: "0% 0% -75% 0%", threshold: 1 }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="sticky top-24">
      <p className="mb-3 text-sm font-semibold">On This Page</p>
      <ul className="space-y-2 border-l border-border">
        {items.map((item) => (
          <li key={item.href}>
            <a
              href={item.href}
              className={cn(
                "-ml-px block border-l-2 pl-4 text-sm transition-colors",
                active === item.href
                  ? "border-foreground font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {item.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
