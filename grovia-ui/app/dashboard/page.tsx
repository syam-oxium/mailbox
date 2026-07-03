import { ChevronDown, Filter, LayoutGrid, Calendar } from "lucide-react";

import { DashboardHeader } from "@/components/app/dashboard-header";
import { KanbanBoard } from "@/components/app/kanban-board";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function DashboardOverviewPage() {
  return (
    <>
      <DashboardHeader section="App Design" />

      <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
        {/* Board toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">App Design</h1>
            <p className="text-sm text-muted-foreground">
              7 tasks across 3 stages · updated just now
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Filter className="size-4" />
                  Filter
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Priority</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked>Low</DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked>High</DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked>
                  Completed
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button variant="outline" size="sm">
              <Calendar className="size-4" />
              Today
              <ChevronDown className="size-4" />
            </Button>

            <Button variant="secondary" size="sm">
              <LayoutGrid className="size-4" />
              Board
            </Button>
          </div>
        </div>

        <KanbanBoard />
      </div>
    </>
  );
}
