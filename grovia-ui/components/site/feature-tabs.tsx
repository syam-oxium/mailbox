"use client";

import * as React from "react";
import {
  LayoutDashboard,
  LineChart,
  Workflow,
  Users,
  Sparkles,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

interface FeatureTab {
  value: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
  heading: string;
  body: string;
  panelClassName: string;
}

interface InviteAvatar {
  initials: string;
  className: string;
}

const INVITE_AVATARS: ReadonlyArray<InviteAvatar> = [
  { initials: "AR", className: "bg-chart-1/60 text-foreground" },
  { initials: "MK", className: "bg-chart-2/50 text-foreground" },
  { initials: "JD", className: "bg-chart-3/50 text-foreground" },
  { initials: "SL", className: "bg-chart-5/50 text-foreground" },
];

const FEATURE_TABS: ReadonlyArray<FeatureTab> = [
  {
    value: "client-portal",
    label: "Client portal",
    icon: LayoutDashboard,
    badge: "Client portal",
    heading: "Built for growing teams",
    body: "Give every client a polished, branded home base. Onboard them in seconds with a shareable invite link and keep all conversations, files, and updates in one warm, organized place.",
    panelClassName: "from-chart-1/40 via-highlight/30 to-chart-2/30",
  },
  {
    value: "kpi-tracking",
    label: "KPI tracking",
    icon: LineChart,
    badge: "KPI tracking",
    heading: "Numbers that stay in focus",
    body: "Track the metrics that move your business with live dashboards. Surface trends early, share progress with stakeholders, and turn raw data into decisions your whole team can rally behind.",
    panelClassName: "from-chart-2/40 via-chart-4/25 to-highlight/30",
  },
  {
    value: "workflow-automation",
    label: "Workflow automation",
    icon: Workflow,
    badge: "Workflow automation",
    heading: "Let the busywork run itself",
    body: "Automate handoffs, reminders, and approvals so nothing slips through the cracks. Build flows once and let them quietly handle the repetitive work while your team focuses on what matters.",
    panelClassName: "from-chart-5/35 via-chart-3/25 to-highlight/30",
  },
  {
    value: "team-management",
    label: "Team management",
    icon: Users,
    badge: "Team management",
    heading: "Keep everyone in sync",
    body: "Invite teammates, assign roles, and manage access from a single view. Everyone sees the right work at the right time, so your team stays aligned without the endless status pings.",
    panelClassName: "from-chart-3/35 via-highlight/30 to-chart-1/35",
  },
];

function InvitePill() {
  return (
    <div className="inline-flex items-center gap-3 rounded-full bg-primary px-3 py-2 text-primary-foreground shadow-pill">
      <div className="flex -space-x-2">
        {INVITE_AVATARS.map((avatar) => (
          <Avatar
            key={avatar.initials}
            className="size-7 border-2 border-primary"
          >
            <AvatarFallback
              className={cn("text-[10px] font-semibold", avatar.className)}
            >
              {avatar.initials}
            </AvatarFallback>
          </Avatar>
        ))}
        <span className="flex size-7 items-center justify-center rounded-full border-2 border-primary bg-secondary text-[10px] font-semibold text-foreground">
          +2
        </span>
      </div>
      <span className="pr-1 text-sm font-semibold">Invite</span>
    </div>
  );
}

interface FeaturePreviewProps {
  panelClassName: string;
  idPrefix: string;
}

function FeaturePreview({ panelClassName, idPrefix }: FeaturePreviewProps) {
  const usernameId = `${idPrefix}-username`;
  const emailId = `${idPrefix}-email`;

  return (
    <div
      className={cn(
        "relative flex flex-col gap-6 overflow-hidden rounded-xl bg-gradient-to-br p-6 sm:p-8",
        panelClassName
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-card/40 blur-2xl"
      />
      <div className="relative flex items-center justify-between gap-4">
        <InvitePill />
        <span className="flex size-10 items-center justify-center rounded-full bg-card text-foreground shadow-soft">
          <Sparkles className="size-5" />
        </span>
      </div>

      <div className="relative rounded-xl border border-border/60 bg-card p-5 shadow-card sm:p-6">
        <h3 className="text-xl font-semibold tracking-tight text-foreground">
          Welcome!
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Set up your workspace in a couple of taps.
        </p>
        <div className="mt-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={usernameId}>Username</Label>
            <Input
              id={usernameId}
              placeholder="grovia.team"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={emailId}>Email</Label>
            <Input
              id={emailId}
              type="email"
              placeholder="hello@grovia.com"
              autoComplete="off"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function FeatureTabs() {
  return (
    <section className="w-full bg-background py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl md:text-5xl">
            Built for high performance
          </h2>
          <p className="mt-4 text-base text-muted-foreground sm:text-lg">
            Everything your team needs to onboard clients, track what matters,
            and keep work moving — wrapped in one calm, dependable workspace.
          </p>
        </div>

        <Tabs
          defaultValue={FEATURE_TABS[0].value}
          className="mt-12 flex flex-col items-center"
        >
          <TabsList className="flex h-auto max-w-full flex-wrap justify-center gap-1 rounded-full p-1.5">
            {FEATURE_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="data-[state=active]:shadow-soft"
                >
                  <Icon className="size-4" />
                  {tab.label}
                </TabsTrigger>
              );
            })}
          </TabsList>

          {FEATURE_TABS.map((tab) => (
            <TabsContent
              key={tab.value}
              value={tab.value}
              className="mt-10 w-full focus-visible:outline-none"
            >
              <Card className="overflow-hidden shadow-float">
                <div className="grid grid-cols-1 lg:grid-cols-2">
                  <div className="p-4 sm:p-6 lg:p-8">
                    <FeaturePreview
                      panelClassName={tab.panelClassName}
                      idPrefix={tab.value}
                    />
                  </div>

                  <div className="flex flex-col justify-center gap-5 p-6 sm:p-8 lg:p-12">
                    <Badge
                      variant="highlight"
                      className="w-fit uppercase tracking-wide"
                    >
                      {tab.badge}
                    </Badge>
                    <h3 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                      {tab.heading}
                    </h3>
                    <p className="text-base leading-relaxed text-muted-foreground">
                      {tab.body}
                    </p>
                  </div>
                </div>
              </Card>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}
