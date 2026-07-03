"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { docGroups } from "@/lib/registry";
import { Input } from "@/components/ui/input";

function hrefFor(groupTitle: string, slug: string) {
  if (groupTitle === "Getting Started") {
    return slug === "introduction" ? "/docs" : `/docs/${slug}`;
  }
  return `/docs/components/${slug}`;
}

export function DocsNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [query, setQuery] = React.useState("");

  const groups = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docGroups;
    return docGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.name.toLowerCase().includes(q)),
      }))
      .filter((g) => g.items.length > 0);
  }, [query]);

  return (
    <div className="flex h-full flex-col">
      <div className="relative px-1 pb-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search components…"
          className="h-9 rounded-full pl-9 text-sm"
          aria-label="Search components"
        />
      </div>

      <nav className="scrollbar-soft flex-1 space-y-6 overflow-y-auto px-1 pb-10">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground/80">
              {group.title}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const href = hrefFor(group.title, item.slug);
                const active = pathname === href;
                return (
                  <li key={item.slug}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      className={cn(
                        "flex items-center rounded-lg px-3 py-1.5 text-sm transition-colors",
                        active
                          ? "bg-highlight font-medium text-highlight-foreground"
                          : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      )}
                    >
                      {item.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 ? (
          <p className="px-3 text-sm text-muted-foreground">No matches.</p>
        ) : null}
      </nav>
    </div>
  );
}
