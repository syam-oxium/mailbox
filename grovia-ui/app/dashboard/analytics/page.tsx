"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Activity,
  Users,
  MousePointerClick,
  UserMinus,
} from "lucide-react";

import { DashboardHeader } from "@/components/app/dashboard-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

// ── Data ────────────────────────────────────────────────────────────────────

interface KpiStat {
  key: string;
  label: string;
  value: string;
  delta: string;
  trend: "up" | "down";
  good: boolean;
  icon: React.ComponentType<{ className?: string }>;
  spark: number[];
}

const kpis: readonly KpiStat[] = [
  {
    key: "revenue",
    label: "Revenue",
    value: "$84,210",
    delta: "12.4%",
    trend: "up",
    good: true,
    icon: Activity,
    spark: [42, 50, 47, 58, 55, 66, 72, 81],
  },
  {
    key: "users",
    label: "Active users",
    value: "18,940",
    delta: "8.1%",
    trend: "up",
    good: true,
    icon: Users,
    spark: [60, 58, 64, 62, 70, 74, 78, 86],
  },
  {
    key: "sessions",
    label: "Sessions",
    value: "126,430",
    delta: "3.2%",
    trend: "down",
    good: false,
    icon: MousePointerClick,
    spark: [88, 82, 84, 79, 76, 80, 73, 70],
  },
  {
    key: "churn",
    label: "Churn rate",
    value: "2.4%",
    delta: "0.6%",
    trend: "down",
    good: true,
    icon: UserMinus,
    spark: [55, 52, 50, 48, 46, 44, 41, 39],
  },
] as const;

interface EngagementPoint {
  month: string;
  active: number;
  returning: number;
}

const engagementData: readonly EngagementPoint[] = [
  { month: "Jan", active: 58, returning: 44 },
  { month: "Feb", active: 64, returning: 49 },
  { month: "Mar", active: 71, returning: 55 },
  { month: "Apr", active: 66, returning: 52 },
  { month: "May", active: 78, returning: 61 },
  { month: "Jun", active: 85, returning: 67 },
  { month: "Jul", active: 81, returning: 64 },
  { month: "Aug", active: 90, returning: 72 },
  { month: "Sep", active: 86, returning: 69 },
  { month: "Oct", active: 94, returning: 76 },
  { month: "Nov", active: 88, returning: 71 },
  { month: "Dec", active: 97, returning: 80 },
];

const engagementConfig = {
  active: { label: "Active users", color: "hsl(var(--chart-1))" },
  returning: { label: "Returning", color: "hsl(var(--chart-2))" },
} satisfies ChartConfig;

interface ChannelSlice {
  channel: string;
  visitors: number;
  fill: string;
}

const channelData: readonly ChannelSlice[] = [
  { channel: "organic", visitors: 4120, fill: "var(--color-organic)" },
  { channel: "referral", visitors: 2810, fill: "var(--color-referral)" },
  { channel: "social", visitors: 1960, fill: "var(--color-social)" },
  { channel: "email", visitors: 1340, fill: "var(--color-email)" },
  { channel: "direct", visitors: 980, fill: "var(--color-direct)" },
];

const channelConfig = {
  visitors: { label: "Visitors" },
  organic: { label: "Organic", color: "hsl(var(--chart-1))" },
  referral: { label: "Referral", color: "hsl(var(--chart-2))" },
  social: { label: "Social", color: "hsl(var(--chart-3))" },
  email: { label: "Email", color: "hsl(var(--chart-4))" },
  direct: { label: "Direct", color: "hsl(var(--chart-5))" },
} satisfies ChartConfig;

interface ActivityItem {
  id: string;
  name: string;
  initials: string;
  color: string;
  action: string;
  time: string;
  status: string;
  statusVariant: "success" | "warning" | "sky" | "violet" | "rose";
}

const recentActivity: readonly ActivityItem[] = [
  {
    id: "a1",
    name: "Mara Jensen",
    initials: "MJ",
    color: "bg-chart-1",
    action: "upgraded to the Scale plan",
    time: "2m ago",
    status: "Upgrade",
    statusVariant: "success",
  },
  {
    id: "a2",
    name: "Caleb Frost",
    initials: "CF",
    color: "bg-chart-2",
    action: "started a 14-day trial",
    time: "26m ago",
    status: "Trial",
    statusVariant: "sky",
  },
  {
    id: "a3",
    name: "Grace Huang",
    initials: "GH",
    color: "bg-chart-3",
    action: "submitted a support ticket",
    time: "1h ago",
    status: "Pending",
    statusVariant: "warning",
  },
  {
    id: "a4",
    name: "Liam Ferro",
    initials: "LF",
    color: "bg-chart-5",
    action: "invited 3 teammates",
    time: "3h ago",
    status: "Team",
    statusVariant: "violet",
  },
  {
    id: "a5",
    name: "Noor Abadi",
    initials: "NA",
    color: "bg-chart-4",
    action: "cancelled their subscription",
    time: "5h ago",
    status: "Churned",
    statusVariant: "rose",
  },
];

// ── Sparkline ─────────────────────────────────────────────────────────────────

function Sparkline({ points, positive }: { points: number[]; positive: boolean }) {
  const width = 96;
  const height = 32;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const range = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : width;

  const coords = points.map((p, i) => {
    const x = i * step;
    const y = height - ((p - min) / range) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const stroke = positive ? "hsl(var(--success))" : "hsl(var(--destructive))";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-8 w-24"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={area} fill={stroke} fillOpacity={0.12} stroke="none" />
      <path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const totalVisitors = React.useMemo(
    () => channelData.reduce((sum, slice) => sum + slice.visitors, 0),
    []
  );

  return (
    <>
      <DashboardHeader section="Analytics" />

      <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
        {/* Page intro */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Analytics overview
            </h1>
            <p className="text-sm text-muted-foreground">
              How your product is performing over the last 12 months.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="highlight" className="hidden sm:inline-flex">
              Live
            </Badge>
            <Button variant="outline" size="sm">
              <Download className="size-4" />
              Export
            </Button>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            const TrendIcon = kpi.trend === "up" ? ArrowUpRight : ArrowDownRight;
            return (
              <Card key={kpi.key} className="overflow-hidden">
                <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                  <CardDescription className="text-sm font-medium text-muted-foreground">
                    {kpi.label}
                  </CardDescription>
                  <span className="grid size-9 place-items-center rounded-full bg-secondary text-foreground">
                    <Icon className="size-4" />
                  </span>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-end justify-between gap-2">
                    <div className="text-3xl font-semibold tracking-tight text-foreground">
                      {kpi.value}
                    </div>
                    <Sparkline points={kpi.spark} positive={kpi.good} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={kpi.good ? "success" : "destructive"}>
                      <TrendIcon className="size-3" />
                      {kpi.delta}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      vs. last month
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Charts row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Engagement (large) */}
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Engagement</CardTitle>
                <CardDescription>
                  Active vs. returning users per month
                </CardDescription>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <Badge variant="sky">
                  <span className="size-2 rounded-full bg-chart-1" />
                  Active
                </Badge>
                <Badge variant="secondary">
                  <span className="size-2 rounded-full bg-chart-2" />
                  Returning
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <ChartContainer
                config={engagementConfig}
                className="aspect-auto h-[300px] w-full"
              >
                <AreaChart
                  data={[...engagementData]}
                  margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="fillActive" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor="var(--color-active)"
                        stopOpacity={0.85}
                      />
                      <stop
                        offset="95%"
                        stopColor="var(--color-active)"
                        stopOpacity={0.1}
                      />
                    </linearGradient>
                    <linearGradient
                      id="fillReturning"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="var(--color-returning)"
                        stopOpacity={0.7}
                      />
                      <stop
                        offset="95%"
                        stopColor="var(--color-returning)"
                        stopOpacity={0.08}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="month"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    width={32}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent indicator="line" />}
                  />
                  <Area
                    dataKey="returning"
                    type="monotone"
                    fill="url(#fillReturning)"
                    stroke="var(--color-returning)"
                    strokeWidth={2}
                    stackId="a"
                  />
                  <Area
                    dataKey="active"
                    type="monotone"
                    fill="url(#fillActive)"
                    stroke="var(--color-active)"
                    strokeWidth={2}
                    stackId="b"
                  />
                </AreaChart>
              </ChartContainer>
            </CardContent>
          </Card>

          {/* Traffic by channel (donut) */}
          <Card>
            <CardHeader>
              <CardTitle>Traffic by channel</CardTitle>
              <CardDescription>Where visitors come from</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer
                config={channelConfig}
                className="mx-auto aspect-square h-[260px]"
              >
                <PieChart>
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent nameKey="visitors" hideLabel />}
                  />
                  <Pie
                    data={[...channelData]}
                    dataKey="visitors"
                    nameKey="channel"
                    innerRadius={58}
                    outerRadius={88}
                    strokeWidth={4}
                    paddingAngle={2}
                  >
                    {channelData.map((slice) => (
                      <Cell key={slice.channel} fill={slice.fill} />
                    ))}
                  </Pie>
                  <ChartLegend
                    content={<ChartLegendContent nameKey="channel" />}
                    className="-translate-y-1 flex-wrap gap-2 [&>*]:basis-1/4 [&>*]:justify-center"
                  />
                </PieChart>
              </ChartContainer>
              <p className="mt-1 text-center text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {totalVisitors.toLocaleString()}
                </span>{" "}
                total visitors this month
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Secondary row: weekly sessions bar + recent activity */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Weekly sessions */}
          <Card>
            <CardHeader>
              <CardTitle>Weekly sessions</CardTitle>
              <CardDescription>Sessions by day of week</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer
                config={{
                  active: { label: "Sessions", color: "hsl(var(--chart-2))" },
                }}
                className="aspect-auto h-[240px] w-full"
              >
                <BarChart
                  data={[
                    { day: "Mon", active: 62 },
                    { day: "Tue", active: 74 },
                    { day: "Wed", active: 81 },
                    { day: "Thu", active: 69 },
                    { day: "Fri", active: 90 },
                    { day: "Sat", active: 53 },
                    { day: "Sun", active: 47 },
                  ]}
                  margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="day"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    width={32}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  <Bar
                    dataKey="active"
                    fill="var(--color-active)"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          {/* Recent activity */}
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>Latest events across your account</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                View all
              </Button>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border/60">
                {recentActivity.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <Avatar className="size-9 shrink-0">
                      <AvatarFallback
                        className={cn("text-xs text-white", item.color)}
                      >
                        {item.initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-foreground">
                        <span className="font-semibold">{item.name}</span>{" "}
                        <span className="text-muted-foreground">
                          {item.action}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">{item.time}</p>
                    </div>
                    <Badge variant={item.statusVariant} className="shrink-0">
                      {item.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
