import {
  ArrowRight,
  Plus,
  Boxes,
  CalendarDays,
  CreditCard,
  Database,
  Figma,
  Github,
  Mail,
  MessageSquare,
  Slack,
  Sparkles,
  Video,
  Webhook,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface ChecklistItem {
  step: string;
  title: string;
}

interface AppTile {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  tint: string;
}

const checklist: readonly ChecklistItem[] = [
  { step: "01", title: "Explore 50+ supported integrations" },
  { step: "02", title: "Securely link your account" },
  { step: "03", title: "Sync and streamline your workflow" },
];

const appTiles: readonly AppTile[] = [
  { label: "Slack", Icon: Slack, tint: "bg-chart-1/15 text-chart-1" },
  { label: "GitHub", Icon: Github, tint: "bg-chart-2/15 text-chart-2" },
  { label: "Figma", Icon: Figma, tint: "bg-chart-3/15 text-chart-3" },
  { label: "Calendar", Icon: CalendarDays, tint: "bg-chart-4/15 text-chart-4" },
  { label: "Database", Icon: Database, tint: "bg-chart-5/15 text-chart-5" },
  { label: "Mail", Icon: Mail, tint: "bg-chart-1/15 text-chart-1" },
  { label: "Payments", Icon: CreditCard, tint: "bg-chart-2/15 text-chart-2" },
  { label: "Meetings", Icon: Video, tint: "bg-chart-3/15 text-chart-3" },
  { label: "Messages", Icon: MessageSquare, tint: "bg-chart-4/15 text-chart-4" },
  { label: "Webhooks", Icon: Webhook, tint: "bg-chart-5/15 text-chart-5" },
  { label: "Bundles", Icon: Boxes, tint: "bg-chart-1/15 text-chart-1" },
  { label: "Automations", Icon: Sparkles, tint: "bg-chart-2/15 text-chart-2" },
];

export function Integrations() {
  return (
    <section className="w-full bg-background py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
        {/* Left column */}
        <div className="flex flex-col">
          <h2 className="max-w-md text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Powerful integrations
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
            Connect the tools your team already loves. Grovia plugs into your
            stack in minutes, so your data and workflows stay perfectly in sync.
          </p>

          <div className="mt-8">
            <Button size="lg" className="group pr-2">
              Get started
              <span className="ml-1 flex size-7 items-center justify-center rounded-full bg-primary-foreground transition-transform group-hover:translate-x-0.5">
                <ArrowRight className="size-4 text-primary" />
              </span>
            </Button>
          </div>

          {/* Decorative plus markers */}
          <div
            aria-hidden="true"
            className="mt-10 flex items-center gap-6 text-muted-foreground/40"
          >
            {Array.from({ length: 5 }).map((_, index) => (
              <Plus key={index} className="size-5" strokeWidth={1.5} />
            ))}
          </div>

          {/* Numbered checklist */}
          <ul className="mt-10 flex flex-col gap-6">
            {checklist.map((item) => (
              <li key={item.step} className="flex items-center gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-pill">
                  {item.step}
                </span>
                <span className="text-base font-medium text-foreground">
                  {item.title}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right column: app icon grid */}
        <div className="grid grid-cols-2 gap-4 sm:gap-5">
          {appTiles.map((tile) => {
            const { Icon } = tile;
            return (
              <Card
                key={tile.label}
                className="flex aspect-square flex-col items-center justify-center gap-3 border-border/60 bg-card p-6 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-card"
              >
                <span
                  className={cn(
                    "flex size-14 items-center justify-center rounded-xl",
                    tile.tint
                  )}
                >
                  <Icon className="size-7" />
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  {tile.label}
                </span>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
