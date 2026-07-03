"use client";

import * as React from "react";
import { MessageCircle, Paperclip, MoreHorizontal, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type Priority = "Low" | "High" | "Completed";

interface Task {
  id: string;
  title: string;
  description?: string;
  priority: Priority;
  cover?: string;
  comments: number;
  files: number;
  members: { initials: string; color: string }[];
}

interface Column {
  id: string;
  title: string;
  accent: string;
  tasks: Task[];
}

const priorityVariant: Record<Priority, React.ComponentProps<typeof Badge>["variant"]> = {
  Low: "warning",
  High: "rose",
  Completed: "success",
};

const m = (initials: string, color: string) => ({ initials, color });

const columns: Column[] = [
  {
    id: "todo",
    title: "To Do",
    accent: "bg-muted-foreground/40",
    tasks: [
      {
        id: "t1",
        title: "Brainstorming",
        description:
          "Brainstorming brings team members' diverse experience into play.",
        priority: "Low",
        comments: 12,
        files: 0,
        members: [m("AO", "bg-chart-1"), m("LM", "bg-chart-2"), m("PN", "bg-chart-3")],
      },
      {
        id: "t2",
        title: "Research",
        description: "User research helps you create an optimal product for users.",
        priority: "High",
        cover: "from-chart-4/80 via-chart-1/60 to-chart-3/70",
        comments: 10,
        files: 3,
        members: [m("TB", "bg-chart-5"), m("HS", "bg-chart-2")],
      },
      {
        id: "t3",
        title: "Wireframes",
        description: "Low-fidelity wireframes for the onboarding flow.",
        priority: "Low",
        comments: 4,
        files: 1,
        members: [m("AO", "bg-chart-1")],
      },
    ],
  },
  {
    id: "progress",
    title: "On Progress",
    accent: "bg-chart-4",
    tasks: [
      {
        id: "t4",
        title: "Onboarding Illustrations",
        priority: "Low",
        cover: "from-chart-2/70 via-chart-5/50 to-chart-1/60",
        comments: 12,
        files: 0,
        members: [m("LM", "bg-chart-2"), m("PN", "bg-chart-3"), m("TB", "bg-chart-5")],
      },
      {
        id: "t5",
        title: "Moodboard",
        priority: "Low",
        cover: "from-chart-3/70 via-chart-4/60 to-chart-1/60",
        comments: 9,
        files: 2,
        members: [m("HS", "bg-chart-2"), m("AO", "bg-chart-1")],
      },
    ],
  },
  {
    id: "done",
    title: "Done",
    accent: "bg-success",
    tasks: [
      {
        id: "t6",
        title: "Desktop App Design",
        priority: "Completed",
        cover: "from-chart-1/80 via-chart-4/60 to-chart-3/60",
        comments: 12,
        files: 4,
        members: [m("PN", "bg-chart-3"), m("LM", "bg-chart-2")],
      },
      {
        id: "t7",
        title: "Smart Features",
        description:
          "Brainstorming brings team members' diverse experience into play.",
        priority: "Completed",
        comments: 12,
        files: 0,
        members: [m("TB", "bg-chart-5"), m("HS", "bg-chart-2"), m("AO", "bg-chart-1")],
      },
    ],
  },
];

function TaskCard({ task }: { task: Task }) {
  return (
    <article className="group rounded-xl border border-border/60 bg-card p-4 shadow-soft transition-shadow hover:shadow-card">
      <div className="mb-2 flex items-center justify-between">
        <Badge variant={priorityVariant[task.priority]}>{task.priority}</Badge>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
              aria-label="Task actions"
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem>Edit task</DropdownMenuItem>
            <DropdownMenuItem>Duplicate</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive">
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <h4 className="font-semibold leading-tight">{task.title}</h4>

      {task.cover ? (
        <div
          className={cn(
            "mt-3 h-28 rounded-lg bg-gradient-to-br",
            task.cover
          )}
          aria-hidden
        />
      ) : null}

      {task.description ? (
        <p className="mt-2 text-sm text-muted-foreground">{task.description}</p>
      ) : null}

      <div className="mt-4 flex items-center justify-between">
        <div className="flex -space-x-2">
          {task.members.map((member) => (
            <Avatar
              key={member.initials}
              className="size-6 border-2 border-card"
            >
              <AvatarFallback className={cn("text-[10px] text-white", member.color)}>
                {member.initials}
              </AvatarFallback>
            </Avatar>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <MessageCircle className="size-3.5" />
            {task.comments}
          </span>
          <span className="flex items-center gap-1">
            <Paperclip className="size-3.5" />
            {task.files} files
          </span>
        </div>
      </div>
    </article>
  );
}

export function KanbanBoard() {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
      {columns.map((column) => (
        <section key={column.id} className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={cn("size-2 rounded-full", column.accent)} />
              <h3 className="font-semibold">{column.title}</h3>
              <span className="grid size-5 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                {column.tasks.length}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7 text-muted-foreground"
              aria-label={`Add task to ${column.title}`}
            >
              <Plus className="size-4" />
            </Button>
          </div>

          <div className="flex flex-col gap-4">
            {column.tasks.map((task) => (
              <TaskCard key={task.id} task={task} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
