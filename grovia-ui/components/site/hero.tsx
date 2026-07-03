import { ArrowRight, Edit3, MessageCircle, Star } from "lucide-react";

import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface Customer {
  name: string;
  role: string;
  initials: string;
  avatarClassName: string;
}

interface ChartBar {
  day: string;
  height: string;
  colorClassName: string;
}

const customers: ReadonlyArray<Customer> = [
  {
    name: "Amara Okafor",
    role: "Product Lead",
    initials: "AO",
    avatarClassName: "bg-chart-1/40 text-foreground",
  },
  {
    name: "Diego Marti",
    role: "Growth Manager",
    initials: "DM",
    avatarClassName: "bg-chart-2/40 text-foreground",
  },
  {
    name: "Lena Fischer",
    role: "Operations",
    initials: "LF",
    avatarClassName: "bg-chart-3/40 text-foreground",
  },
];

const chartBars: ReadonlyArray<ChartBar> = [
  { day: "M", height: "h-9", colorClassName: "bg-chart-1" },
  { day: "T", height: "h-16", colorClassName: "bg-chart-2" },
  { day: "W", height: "h-11", colorClassName: "bg-chart-3" },
  { day: "T", height: "h-20", colorClassName: "bg-chart-4" },
  { day: "F", height: "h-14", colorClassName: "bg-chart-5" },
  { day: "S", height: "h-8", colorClassName: "bg-chart-2" },
  { day: "S", height: "h-12", colorClassName: "bg-chart-1" },
];

export function Hero() {
  return (
    <section className="relative w-full overflow-hidden bg-background">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-12 px-6 py-16 sm:py-20 lg:grid-cols-2 lg:gap-8 lg:px-8 lg:py-28">
        {/* Left column: copy + CTAs */}
        <div className="flex flex-col items-start gap-7 text-left">
          <Badge variant="highlight" className="px-3 py-1 text-[11px] uppercase tracking-[0.14em]">
            Team management
          </Badge>

          <h1 className="text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            Strategy and growth for modern teams
          </h1>

          <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Align your people, track the work that matters, and grow with
            confidence. Grovia gives modern teams a calm, focused home for every
            decision.
          </p>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
            <Button size="lg" className="pl-6 pr-2.5">
              Get started
              <span className="ml-1 flex size-7 items-center justify-center rounded-full bg-primary-foreground">
                <ArrowRight className="size-4 text-primary" aria-hidden="true" />
              </span>
            </Button>
            <Button variant="outline" size="lg">
              Contact us
            </Button>
          </div>
        </div>

        {/* Right column: overlapping floating cards */}
        <div className="relative mx-auto w-full max-w-md lg:mx-0 lg:max-w-none">
          <div className="relative pb-20 pt-2 sm:pb-24">
            {/* Customers list card */}
            <Card className="relative z-10 w-full rounded-xl border-border/60 bg-card p-5 shadow-float sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  Customers
                </h2>
                <span className="text-xs font-medium text-muted-foreground">
                  This week
                </span>
              </div>

              <ul className="flex flex-col gap-2.5">
                {customers.map((customer, index) => {
                  const isHighlighted = index === 0;
                  return (
                    <li
                      key={customer.name}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors",
                        isHighlighted ? "bg-highlight" : "hover:bg-accent"
                      )}
                    >
                      <Avatar className="size-9">
                        <AvatarFallback
                          className={cn(
                            "text-xs font-semibold",
                            customer.avatarClassName
                          )}
                        >
                          {customer.initials}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-sm font-semibold",
                            isHighlighted
                              ? "text-highlight-foreground"
                              : "text-foreground"
                          )}
                        >
                          {customer.name}
                        </p>
                        <p
                          className={cn(
                            "truncate text-xs",
                            isHighlighted
                              ? "text-highlight-foreground/70"
                              : "text-muted-foreground"
                          )}
                        >
                          {customer.role}
                        </p>
                      </div>

                      {isHighlighted ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${customer.name}`}
                            className="flex size-7 items-center justify-center rounded-full bg-card text-foreground shadow-soft transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Edit3 className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Star ${customer.name}`}
                            className="flex size-7 items-center justify-center rounded-full bg-card text-foreground shadow-soft transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Star className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Message ${customer.name}`}
                            className="flex size-7 items-center justify-center rounded-full bg-card text-foreground shadow-soft transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <MessageCircle
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-muted-foreground">
                          Active
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* Overlapping stat card */}
            <Card className="absolute -bottom-2 right-0 z-20 w-[16rem] rounded-xl border-border/60 bg-card p-5 shadow-float sm:-right-6 sm:w-[18rem]">
              <div className="mb-3 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Daily Average
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tracking-tight text-foreground">
                    2h 20m
                  </p>
                </div>
                <Badge variant="success" className="px-2 py-0.5 text-[10px]">
                  +12%
                </Badge>
              </div>

              <div className="flex h-24 items-end justify-between gap-1.5">
                {chartBars.map((bar, index) => (
                  <div
                    key={`${bar.day}-${index}`}
                    className="flex flex-1 flex-col items-center gap-1.5"
                  >
                    <div
                      className={cn(
                        "w-full rounded-full",
                        bar.height,
                        bar.colorClassName
                      )}
                    />
                    <span className="text-[10px] font-medium text-muted-foreground">
                      {bar.day}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
}
