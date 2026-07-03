"use client";

import * as React from "react";
import {
  CheckCircle2,
  ListTodo,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";

import { DashboardHeader } from "@/components/app/dashboard-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type TaskStatus = "todo" | "in-progress" | "done";
type TaskPriority = "Low" | "High";

interface Assignee {
  name: string;
  initials: string;
  color: string;
}

interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee: Assignee;
  due: string;
}

const ASSIGNEES = {
  maya: { name: "Maya Johnson", initials: "MJ", color: "bg-chart-1" },
  caleb: { name: "Caleb Ford", initials: "CF", color: "bg-chart-2" },
  grace: { name: "Grace Hill", initials: "GH", color: "bg-chart-3" },
  liam: { name: "Liam Frost", initials: "LF", color: "bg-chart-5" },
  nora: { name: "Nora Patel", initials: "NP", color: "bg-chart-4" },
} satisfies Record<string, Assignee>;

const INITIAL_TASKS: readonly Task[] = [
  {
    id: "t-1",
    title: "Finalize Q3 onboarding flow",
    description: "Wire up the welcome checklist and empty states.",
    status: "in-progress",
    priority: "High",
    assignee: ASSIGNEES.maya,
    due: "Jun 30",
  },
  {
    id: "t-2",
    title: "Review pricing page copy",
    description: "Tighten headlines and align with brand voice.",
    status: "todo",
    priority: "Low",
    assignee: ASSIGNEES.caleb,
    due: "Jul 2",
  },
  {
    id: "t-3",
    title: "Ship dark mode for dashboard",
    description: "Audit contrast tokens across all cards.",
    status: "done",
    priority: "High",
    assignee: ASSIGNEES.liam,
    due: "Jun 24",
  },
  {
    id: "t-4",
    title: "Migrate analytics to new pipeline",
    description: "Backfill last 90 days of event data.",
    status: "in-progress",
    priority: "High",
    assignee: ASSIGNEES.grace,
    due: "Jul 5",
  },
  {
    id: "t-5",
    title: "Draft customer success playbook",
    description: "Outline first-30-days touchpoints.",
    status: "todo",
    priority: "Low",
    assignee: ASSIGNEES.nora,
    due: "Jul 8",
  },
  {
    id: "t-6",
    title: "Fix invoice PDF rendering",
    description: "Line items overflow on multi-page invoices.",
    status: "done",
    priority: "High",
    assignee: ASSIGNEES.caleb,
    due: "Jun 21",
  },
  {
    id: "t-7",
    title: "Plan team offsite agenda",
    description: "Collect session proposals from leads.",
    status: "todo",
    priority: "Low",
    assignee: ASSIGNEES.maya,
    due: "Jul 12",
  },
  {
    id: "t-8",
    title: "Optimize image loading on landing",
    description: "Adopt responsive sizes and lazy loading.",
    status: "in-progress",
    priority: "Low",
    assignee: ASSIGNEES.grace,
    due: "Jul 1",
  },
  {
    id: "t-9",
    title: "Set up weekly NPS survey",
    description: "Automate send and Slack digest of results.",
    status: "done",
    priority: "Low",
    assignee: ASSIGNEES.nora,
    due: "Jun 19",
  },
  {
    id: "t-10",
    title: "Refactor billing webhook handler",
    description: "Add idempotency keys and retry safety.",
    status: "todo",
    priority: "High",
    assignee: ASSIGNEES.liam,
    due: "Jul 6",
  },
];

type FilterValue = "all" | "todo" | "in-progress" | "done";

const FILTERS: ReadonlyArray<{ value: FilterValue; label: string }> = [
  { value: "all", label: "All" },
  { value: "todo", label: "To do" },
  { value: "in-progress", label: "In progress" },
  { value: "done", label: "Done" },
];

function priorityBadge(task: Task) {
  if (task.status === "done") {
    return (
      <Badge variant="success">
        <CheckCircle2 className="size-3" />
        Completed
      </Badge>
    );
  }
  if (task.priority === "High") {
    return <Badge variant="rose">High</Badge>;
  }
  return <Badge variant="secondary">Low</Badge>;
}

function statusMeta(status: TaskStatus): { label: string; className: string } {
  switch (status) {
    case "done":
      return { label: "Done", className: "text-success" };
    case "in-progress":
      return { label: "In progress", className: "text-[hsl(200_70%_34%)]" };
    default:
      return { label: "To do", className: "text-muted-foreground" };
  }
}

export default function TasksPage() {
  const [tasks, setTasks] = React.useState<readonly Task[]>(INITIAL_TASKS);
  const [filter, setFilter] = React.useState<FilterValue>("all");

  const toggleDone = React.useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id
          ? {
              ...task,
              status: task.status === "done" ? "todo" : "done",
            }
          : task
      )
    );
  }, []);

  const removeTask = React.useCallback((id: string) => {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }, []);

  const doneCount = React.useMemo(
    () => tasks.filter((t) => t.status === "done").length,
    [tasks]
  );
  const totalCount = tasks.length;
  const completionPct =
    totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

  const counts = React.useMemo(() => {
    return {
      all: tasks.length,
      todo: tasks.filter((t) => t.status === "todo").length,
      "in-progress": tasks.filter((t) => t.status === "in-progress").length,
      done: tasks.filter((t) => t.status === "done").length,
    } satisfies Record<FilterValue, number>;
  }, [tasks]);

  const visibleTasks = React.useMemo(() => {
    if (filter === "all") return tasks;
    return tasks.filter((t) => t.status === filter);
  }, [tasks, filter]);

  return (
    <>
      <DashboardHeader section="Tasks" />

      <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
        {/* Page heading + summary */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
              <div className="space-y-1.5">
                <CardTitle className="tracking-tight">My tasks</CardTitle>
                <CardDescription>
                  Stay on top of what your team is shipping this sprint.
                </CardDescription>
              </div>
              <Button size="sm" className="shrink-0">
                <Plus className="size-4" />
                <span className="hidden sm:inline">New task</span>
                <span className="sm:hidden">New</span>
              </Button>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <SummaryStat
                  icon={<ListTodo className="size-4" />}
                  label="Total"
                  value={counts.all}
                  tone="bg-secondary text-secondary-foreground"
                />
                <SummaryStat
                  icon={<ListTodo className="size-4" />}
                  label="To do"
                  value={counts.todo}
                  tone="bg-highlight text-highlight-foreground"
                />
                <SummaryStat
                  icon={<Loader2 className="size-4" />}
                  label="In progress"
                  value={counts["in-progress"]}
                  tone="bg-chart-2/25 text-[hsl(200_70%_34%)]"
                />
                <SummaryStat
                  icon={<CheckCircle2 className="size-4" />}
                  label="Done"
                  value={counts.done}
                  tone="bg-success/15 text-success"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-1.5">
              <CardDescription>Sprint progress</CardDescription>
              <CardTitle className="text-2xl tracking-tight">
                {doneCount} of {totalCount} done
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Progress value={completionPct} aria-label="Sprint completion" />
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {completionPct}% complete
                </span>
                <Badge variant="highlight">
                  {totalCount - doneCount} remaining
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filter tabs */}
        <Tabs
          value={filter}
          onValueChange={(value) => setFilter(value as FilterValue)}
        >
          <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
            {FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value} className="gap-1.5">
                {f.label}
                <span className="rounded-full bg-background/60 px-1.5 text-[11px] font-semibold text-muted-foreground">
                  {counts[f.value]}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {/* Tasks table */}
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 pl-6" aria-label="Done" />
                  <TableHead>Task</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    Priority
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    Assignee
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">Due</TableHead>
                  <TableHead className="w-12 pr-6 text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleTasks.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={6} className="py-14 text-center">
                      <p className="text-sm font-medium text-foreground">
                        Nothing here yet
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        No tasks match this filter.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleTasks.map((task) => {
                    const isDone = task.status === "done";
                    const meta = statusMeta(task.status);
                    return (
                      <TableRow
                        key={task.id}
                        data-state={isDone ? "selected" : undefined}
                      >
                        <TableCell className="pl-6">
                          <Checkbox
                            checked={isDone}
                            onCheckedChange={() => toggleDone(task.id)}
                            aria-label={`Mark "${task.title}" as ${
                              isDone ? "not done" : "done"
                            }`}
                          />
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-col">
                            <span
                              className={cn(
                                "font-medium text-foreground",
                                isDone &&
                                  "text-muted-foreground line-through"
                              )}
                            >
                              {task.title}
                            </span>
                            <span
                              className={cn(
                                "text-xs text-muted-foreground",
                                isDone && "line-through"
                              )}
                            >
                              {task.description}
                            </span>
                            {/* Mobile-only meta row */}
                            <div className="mt-2 flex flex-wrap items-center gap-2 sm:hidden">
                              {priorityBadge(task)}
                              <span
                                className={cn(
                                  "text-[11px] font-medium",
                                  meta.className
                                )}
                              >
                                {meta.label}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                Due {task.due}
                              </span>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="hidden sm:table-cell">
                          {priorityBadge(task)}
                        </TableCell>

                        <TableCell className="hidden md:table-cell">
                          <div className="flex items-center gap-2">
                            <Avatar className="size-8">
                              <AvatarFallback
                                className={cn(
                                  "text-[11px] text-white",
                                  task.assignee.color
                                )}
                              >
                                {task.assignee.initials}
                              </AvatarFallback>
                            </Avatar>
                            <span className="text-sm text-foreground">
                              {task.assignee.name}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="hidden lg:table-cell">
                          <span
                            className={cn(
                              "text-sm text-muted-foreground",
                              isDone && "line-through"
                            )}
                          >
                            {task.due}
                          </span>
                        </TableCell>

                        <TableCell className="pr-6 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${task.title}`}
                              >
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuLabel>Actions</DropdownMenuLabel>
                              <DropdownMenuItem
                                onSelect={() => toggleDone(task.id)}
                              >
                                <CheckCircle2 />
                                {isDone ? "Mark as to do" : "Mark as done"}
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                <Pencil />
                                Edit task
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                <UserPlus />
                                Reassign
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive [&_svg]:text-destructive"
                                onSelect={() => removeTask(task.id)}
                              >
                                <Trash2 />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

interface SummaryStatProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: string;
}

function SummaryStat({ icon, label, value, tone }: SummaryStatProps) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/40 p-3 shadow-soft">
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg",
            tone
          )}
        >
          {icon}
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
        {value}
      </p>
    </div>
  );
}
