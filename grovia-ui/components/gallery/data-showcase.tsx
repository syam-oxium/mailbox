"use client";

import * as React from "react";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowRight, ArrowUpDown, BarChart3, Sparkles } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Separator } from "@/components/ui/separator";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

interface TeamMember {
  name: string;
  initials: string;
  role: string;
  status: "Active" | "Away" | "Invited";
  progress: number;
}

const TEAM: readonly TeamMember[] = [
  { name: "Ada Okoro", initials: "AO", role: "Design Lead", status: "Active", progress: 92 },
  { name: "Leo Marchetti", initials: "LM", role: "Engineering", status: "Active", progress: 78 },
  { name: "Priya Nair", initials: "PN", role: "Product", status: "Away", progress: 64 },
  { name: "Tomas Berg", initials: "TB", role: "Research", status: "Invited", progress: 31 },
  { name: "Hana Sato", initials: "HS", role: "Operations", status: "Active", progress: 85 },
] as const;

const STATUS_VARIANT: Record<TeamMember["status"], "success" | "warning" | "secondary"> = {
  Active: "success",
  Away: "warning",
  Invited: "secondary",
};

const AVATAR_TINTS: readonly string[] = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
];

const SLIDE_GRADIENTS: readonly string[] = [
  "from-chart-1 to-chart-3",
  "from-chart-2 to-chart-4",
  "from-chart-4 to-chart-5",
];

const SCROLL_ACTIVITY: readonly { id: number; label: string; meta: string }[] = Array.from(
  { length: 16 },
  (_, i) => ({
    id: i,
    label: `Deployment #${(1042 - i).toString()}`,
    meta: `${(i % 4) + 1}h ago · ${["build", "review", "merge", "release"][i % 4]}`,
  })
);

const CHART_DATA: readonly { month: string; sessions: number; signups: number }[] = [
  { month: "Jan", sessions: 186, signups: 80 },
  { month: "Feb", sessions: 245, signups: 132 },
  { month: "Mar", sessions: 213, signups: 98 },
  { month: "Apr", sessions: 298, signups: 161 },
  { month: "May", sessions: 264, signups: 140 },
  { month: "Jun", sessions: 331, signups: 188 },
];

const CHART_CONFIG = {
  sessions: { label: "Sessions", color: "hsl(var(--chart-1))" },
  signups: { label: "Signups", color: "hsl(var(--chart-4))" },
} satisfies ChartConfig;

const TABLE_COLUMNS: ColumnDef<TeamMember>[] = [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <button
        type="button"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
      >
        Member
        <ArrowUpDown className="size-3.5" />
      </button>
    ),
    cell: ({ row }) => (
      <span className="font-medium text-foreground">{row.original.name}</span>
    ),
  },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.role}</span>
    ),
  },
  {
    accessorKey: "progress",
    header: ({ column }) => (
      <button
        type="button"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
      >
        Goal
        <ArrowUpDown className="size-3.5" />
      </button>
    ),
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <Progress value={row.original.progress} className="h-1.5 w-20" />
        <span className="text-xs tabular-nums text-muted-foreground">
          {row.original.progress}%
        </span>
      </div>
    ),
  },
];

function SectionCard({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <CardHeader className="space-y-1">
        <CardTitle className="text-base font-semibold tracking-tight">
          {title}
        </CardTitle>
        {description ? (
          <CardDescription className="text-sm">{description}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex-1">{children}</CardContent>
    </Card>
  );
}

function TeamDataTable() {
  const [sorting, setSorting] = React.useState<SortingState>([]);

  const table = useReactTable({
    data: TEAM as TeamMember[],
    columns: TABLE_COLUMNS,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="rounded-[12px] border border-border bg-card shadow-soft">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id}>
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function DataShowcase() {
  return (
    <section className="w-full bg-background py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl space-y-4">
            <Badge variant="highlight" className="w-fit">
              <Sparkles className="size-3.5" />
              Data display
            </Badge>
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
              Everything you need to present data, warmly.
            </h2>
            <p className="text-pretty text-base text-muted-foreground sm:text-lg">
              Tables, charts, badges and loaders — composed from Grovia
              primitives with soft shadows, cream surfaces and a signature
              yellow accent.
            </p>
          </div>
          <Button className="group shrink-0">
            Get started
            <span className="flex size-6 items-center justify-center rounded-full bg-primary-foreground transition-transform group-hover:translate-x-0.5">
              <ArrowRight className="size-3.5 text-primary" />
            </span>
          </Button>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-6">
          {/* Avatar group */}
          <SectionCard
            title="Team"
            description="Avatars, breadcrumb & badges"
            className="lg:col-span-2"
          >
            <div className="space-y-5">
              <div className="flex items-center -space-x-3">
                {TEAM.map((member, i) => (
                  <Avatar
                    key={member.name}
                    className="size-10 border-2 border-card shadow-soft"
                  >
                    <AvatarFallback
                      className={cn(
                        "text-sm font-semibold text-foreground",
                        AVATAR_TINTS[i % AVATAR_TINTS.length]
                      )}
                    >
                      {member.initials}
                    </AvatarFallback>
                  </Avatar>
                ))}
                <span className="flex size-10 items-center justify-center rounded-full border-2 border-card bg-secondary text-xs font-semibold text-muted-foreground shadow-soft">
                  +9
                </span>
              </div>

              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink href="#">Workspace</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbLink href="#">Team</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>Members</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>

              <Separator />

              <div className="flex flex-wrap gap-2">
                <Badge>Default</Badge>
                <Badge variant="secondary">Secondary</Badge>
                <Badge variant="highlight">Highlight</Badge>
                <Badge variant="success">Success</Badge>
                <Badge variant="warning">Warning</Badge>
                <Badge variant="outline">Outline</Badge>
                <Badge variant="destructive">Destructive</Badge>
              </div>
            </div>
          </SectionCard>

          {/* Accordion */}
          <SectionCard
            title="Frequently asked"
            description="Accordion"
            className="lg:col-span-2"
          >
            <Accordion type="single" collapsible defaultValue="item-1">
              <AccordionItem value="item-1">
                <AccordionTrigger>Is the data live?</AccordionTrigger>
                <AccordionContent>
                  Every widget streams from your warehouse and refreshes on a
                  cadence you control.
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="item-2">
                <AccordionTrigger>Can I theme the charts?</AccordionTrigger>
                <AccordionContent>
                  Charts read from the pastel chart tokens, so a single variable
                  change restyles the whole gallery.
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="item-3" className="border-b-0">
                <AccordionTrigger>Is it accessible?</AccordionTrigger>
                <AccordionContent>
                  All primitives ship with Radix keyboard and ARIA support out of
                  the box.
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </SectionCard>

          {/* Aspect ratio gradient */}
          <SectionCard
            title="Cover"
            description="Aspect ratio"
            className="lg:col-span-2"
          >
            <AspectRatio
              ratio={16 / 9}
              className="overflow-hidden rounded-[12px] border border-border/60 shadow-soft"
            >
              <div className="flex size-full items-end bg-gradient-to-br from-chart-2 via-chart-4 to-chart-5 p-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    Q2 Overview
                  </p>
                  <p className="text-xs text-foreground/70">16:9 pastel block</p>
                </div>
              </div>
            </AspectRatio>
          </SectionCard>

          {/* Highlighted table */}
          <SectionCard
            title="Roster"
            description="Table with a highlighted selected row"
            className="lg:col-span-3"
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {TEAM.map((member, i) => (
                  <TableRow
                    key={member.name}
                    data-state={i === 1 ? "selected" : undefined}
                  >
                    <TableCell className="font-medium text-foreground">
                      {member.name}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {member.role}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant={STATUS_VARIANT[member.status]}>
                        {member.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>

          {/* Sortable data-table */}
          <SectionCard
            title="Goals"
            description="Sortable data-table (TanStack)"
            className="lg:col-span-3"
          >
            <TeamDataTable />
          </SectionCard>

          {/* Bar chart */}
          <SectionCard
            title="Engagement"
            description="Recharts bar chart"
            className="lg:col-span-4"
          >
            <ChartContainer config={CHART_CONFIG} className="h-[240px] w-full">
              <BarChart accessibilityLayer data={[...CHART_DATA]}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                />
                <ChartTooltip
                  cursor={false}
                  content={<ChartTooltipContent indicator="dashed" />}
                />
                <Bar
                  dataKey="sessions"
                  fill="var(--color-sessions)"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="signups"
                  fill="var(--color-signups)"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          </SectionCard>

          {/* Skeleton + Progress */}
          <SectionCard
            title="Loading & progress"
            description="Skeleton and progress bars"
            className="lg:col-span-2"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <Skeleton className="size-12 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-20 w-full rounded-[12px]" />
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Storage</span>
                  <span className="tabular-nums">68%</span>
                </div>
                <Progress value={68} />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Bandwidth</span>
                  <span className="tabular-nums">42%</span>
                </div>
                <Progress value={42} />
              </div>
            </div>
          </SectionCard>

          {/* Scroll area */}
          <SectionCard
            title="Activity"
            description="Scroll area"
            className="lg:col-span-2"
          >
            <ScrollArea className="h-[240px] rounded-[12px] border border-border bg-secondary/40 p-1">
              <div className="divide-y divide-border/60">
                {SCROLL_ACTIVITY.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground shadow-soft">
                        <BarChart3 className="size-3.5" />
                      </span>
                      <span className="text-sm font-medium text-foreground">
                        {item.label}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {item.meta}
                    </span>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </SectionCard>

          {/* Carousel */}
          <SectionCard
            title="Highlights"
            description="Carousel"
            className="lg:col-span-2"
          >
            <Carousel
              opts={{ align: "start", loop: true }}
              className="w-full px-1"
            >
              <CarouselContent>
                {SLIDE_GRADIENTS.map((gradient, i) => (
                  <CarouselItem key={i}>
                    <div
                      className={cn(
                        "flex h-[240px] flex-col justify-between rounded-[12px] bg-gradient-to-br p-5 shadow-soft",
                        gradient
                      )}
                    >
                      <span className="text-xs font-semibold uppercase tracking-wide text-foreground/70">
                        Slide {i + 1}
                      </span>
                      <p className="text-lg font-semibold tracking-tight text-foreground">
                        Pastel data block for storytelling.
                      </p>
                    </div>
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselPrevious className="left-2" />
              <CarouselNext className="right-2" />
            </Carousel>
          </SectionCard>

          {/* Pagination */}
          <Card className="flex items-center justify-center p-5 lg:col-span-6">
            <Pagination>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious href="#" />
                </PaginationItem>
                <PaginationItem>
                  <PaginationLink href="#">1</PaginationLink>
                </PaginationItem>
                <PaginationItem>
                  <PaginationLink href="#" isActive>
                    2
                  </PaginationLink>
                </PaginationItem>
                <PaginationItem>
                  <PaginationLink href="#">3</PaginationLink>
                </PaginationItem>
                <PaginationItem>
                  <PaginationNext href="#" />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </Card>
        </div>
      </div>
    </section>
  );
}
