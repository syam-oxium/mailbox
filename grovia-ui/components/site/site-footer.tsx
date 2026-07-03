"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Github,
  Linkedin,
  Sparkles,
  Twitter,
  Youtube,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

interface FooterLink {
  label: string;
  href: string;
}

interface FooterColumn {
  heading: string;
  links: ReadonlyArray<FooterLink>;
}

interface SocialLink {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FOOTER_COLUMNS: ReadonlyArray<FooterColumn> = [
  {
    heading: "Product",
    links: [
      { label: "Components", href: "#components" },
      { label: "Templates", href: "#templates" },
      { label: "Pricing", href: "#pricing" },
      { label: "Changelog", href: "#changelog" },
      { label: "Roadmap", href: "#roadmap" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "About", href: "#about" },
      { label: "Careers", href: "#careers" },
      { label: "Customers", href: "#customers" },
      { label: "Brand", href: "#brand" },
      { label: "Contact", href: "#contact" },
    ],
  },
  {
    heading: "Resources",
    links: [
      { label: "Documentation", href: "#docs" },
      { label: "Guides", href: "#guides" },
      { label: "Blog", href: "#blog" },
      { label: "Community", href: "#community" },
      { label: "Support", href: "#support" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Privacy", href: "#privacy" },
      { label: "Terms", href: "#terms" },
      { label: "License", href: "#license" },
      { label: "Security", href: "#security" },
      { label: "Cookies", href: "#cookies" },
    ],
  },
];

const SOCIAL_LINKS: ReadonlyArray<SocialLink> = [
  { label: "Grovia on X", href: "#x", icon: Twitter },
  { label: "Grovia on GitHub", href: "#github", icon: Github },
  { label: "Grovia on LinkedIn", href: "#linkedin", icon: Linkedin },
  { label: "Grovia on YouTube", href: "#youtube", icon: Youtube },
];

function GroviaWordmark() {
  return (
    <Link
      href="#top"
      className="inline-flex items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-pill">
        <Sparkles className="size-4" />
      </span>
      <span className="text-lg font-semibold tracking-tight text-foreground">
        Grovia UI
      </span>
    </Link>
  );
}

export function SiteFooter() {
  const [email, setEmail] = React.useState("");
  const [subscribed, setSubscribed] = React.useState(false);

  const handleSubscribe = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!email.trim()) {
        return;
      }
      setSubscribed(true);
    },
    [email]
  );

  return (
    <footer className="bg-secondary/40 border-t border-border/60">
      <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Brand + newsletter */}
          <div className="flex flex-col gap-7 lg:col-span-4">
            <GroviaWordmark />
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              The warm, accessible component library for building beautiful
              products faster. Designed for makers who care about the details.
            </p>

            <div className="flex flex-col gap-3">
              <p className="text-sm font-semibold tracking-tight text-foreground">
                Join the newsletter
              </p>
              {subscribed ? (
                <div className="flex items-center gap-2 rounded-[12px] border border-border bg-highlight/40 px-4 py-3 text-sm font-medium text-foreground">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <ArrowRight className="size-3" />
                  </span>
                  You&apos;re on the list. Welcome to Grovia.
                </div>
              ) : (
                <form
                  onSubmit={handleSubscribe}
                  className="flex flex-col gap-3 sm:flex-row sm:items-center"
                >
                  <label htmlFor="grovia-newsletter" className="sr-only">
                    Email address
                  </label>
                  <Input
                    id="grovia-newsletter"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="sm:flex-1"
                  />
                  <Button type="submit" className="group shrink-0 pl-6 pr-2">
                    Subscribe
                    <span className="ml-1 flex size-7 items-center justify-center rounded-full bg-primary-foreground text-primary transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="size-4" />
                    </span>
                  </Button>
                </form>
              )}
              <p className="text-xs text-muted-foreground/80">
                No spam. Unsubscribe anytime.
              </p>
            </div>
          </div>

          {/* Link columns */}
          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-7 lg:col-start-6"
          >
            {FOOTER_COLUMNS.map((column) => (
              <div key={column.heading} className="flex flex-col gap-4">
                <h2 className="text-sm font-semibold tracking-tight text-foreground">
                  {column.heading}
                </h2>
                <ul className="flex flex-col gap-3">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        href={link.href}
                        className={cn(
                          "rounded-lg text-sm text-muted-foreground transition-colors",
                          "hover:text-foreground",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        )}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <Separator className="my-10 bg-border/70" />

        {/* Bottom row */}
        <div className="flex flex-col-reverse items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            &copy; 2026 Grovia UI. All rights reserved.
          </p>

          <div className="flex items-center gap-2">
            {SOCIAL_LINKS.map((social) => {
              const Icon = social.icon;
              return (
                <Link
                  key={social.label}
                  href={social.href}
                  aria-label={social.label}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-soft transition-colors",
                    "hover:bg-accent hover:text-accent-foreground",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  )}
                >
                  <Icon className="size-4" />
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </footer>
  );
}
