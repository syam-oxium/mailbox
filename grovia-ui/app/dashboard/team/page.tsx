"use client";

import * as React from "react";
import {
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Eye,
  MailPlus,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  Users,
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type MemberStatus = "Active" | "Away" | "Invited";
type MemberRole = "Owner" | "Admin" | "Editor" | "Viewer";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  status: MemberStatus;
  joined: string; // ISO date
  avatarColor: string;
}

const ROLE_OPTIONS: readonly MemberRole[] = [
  "Admin",
  "Editor",
  "Viewer",
] as const;

const MEMBERS: readonly TeamMember[] = [
  {
    id: "u-001",
    name: "Maya Johansson",
    email: "maya.johansson@grovia.io",
    role: "Owner",
    status: "Active",
    joined: "2023-02-14",
    avatarColor: "bg-chart-1",
  },
  {
    id: "u-002",
    name: "Caleb Fontaine",
    email: "caleb.fontaine@grovia.io",
    role: "Admin",
    status: "Active",
    joined: "2023-05-02",
    avatarColor: "bg-chart-2",
  },
  {
    id: "u-003",
    name: "Grace Hwang",
    email: "grace.hwang@grovia.io",
    role: "Editor",
    status: "Away",
    joined: "2023-08-19",
    avatarColor: "bg-chart-3",
  },
  {
    id: "u-004",
    name: "Liam Ferreira",
    email: "liam.ferreira@grovia.io",
    role: "Editor",
    status: "Active",
    joined: "2024-01-07",
    avatarColor: "bg-chart-5",
  },
  {
    id: "u-005",
    name: "Priya Nair",
    email: "priya.nair@grovia.io",
    role: "Viewer",
    status: "Active",
    joined: "2024-03-22",
    avatarColor: "bg-chart-4",
  },
  {
    id: "u-006",
    name: "Diego Alvarez",
    email: "diego.alvarez@grovia.io",
    role: "Editor",
    status: "Invited",
    joined: "2024-06-11",
    avatarColor: "bg-chart-2",
  },
  {
    id: "u-007",
    name: "Hannah Brooks",
    email: "hannah.brooks@grovia.io",
    role: "Viewer",
    status: "Away",
    joined: "2024-09-04",
    avatarColor: "bg-chart-3",
  },
  {
    id: "u-008",
    name: "Theo Whitman",
    email: "theo.whitman@grovia.io",
    role: "Viewer",
    status: "Invited",
    joined: "2025-01-28",
    avatarColor: "bg-chart-1",
  },
] as const;

const ROLE_BADGE: Record<MemberRole, NonNullable<BadgeProps["variant"]>> = {
  Owner: "highlight",
  Admin: "violet",
  Editor: "sky",
  Viewer: "secondary",
};

const STATUS_BADGE: Record<MemberStatus, NonNullable<BadgeProps["variant"]>> = {
  Active: "success",
  Away: "warning",
  Invited: "outline",
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function formatJoined(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

interface StatCardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  accentClassName: string;
}

function StatCard({ label, value, icon, accentClassName }: StatCardProps) {
  return (
    <Card className="shadow-soft">
      <CardContent className="flex items-center gap-4 p-5">
        <div
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl",
            accentClassName
          )}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-semibold tracking-tight text-foreground">
            {value}
          </p>
          <p className="truncate text-sm text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function SortableHeader({
  label,
  onToggle,
}: {
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="-ml-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
      <ArrowUpDown className="size-3.5" aria-hidden="true" />
    </button>
  );
}

export default function TeamPage() {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    []
  );
  const [search, setSearch] = React.useState("");
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<MemberRole | "">("");
  const [inviteOpen, setInviteOpen] = React.useState(false);

  const totalMembers = MEMBERS.length;
  const activeMembers = MEMBERS.filter((m) => m.status === "Active").length;
  const pendingInvites = MEMBERS.filter((m) => m.status === "Invited").length;

  const columns = React.useMemo<ColumnDef<TeamMember>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <SortableHeader
            label="Member"
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        filterFn: "includesString",
        cell: ({ row }) => {
          const member = row.original;
          return (
            <div className="flex items-center gap-3">
              <Avatar className="size-9 border border-border/60">
                <AvatarFallback
                  className={cn(
                    "text-xs font-semibold text-white",
                    member.avatarColor
                  )}
                >
                  {getInitials(member.name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  {member.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {member.email}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "role",
        header: ({ column }) => (
          <SortableHeader
            label="Role"
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) => {
          const role = row.original.role;
          return <Badge variant={ROLE_BADGE[role]}>{role}</Badge>;
        },
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <SortableHeader
            label="Status"
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) => {
          const status = row.original.status;
          return (
            <Badge variant={STATUS_BADGE[status]}>
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  status === "Active" && "bg-success",
                  status === "Away" && "bg-warning",
                  status === "Invited" && "bg-muted-foreground"
                )}
                aria-hidden="true"
              />
              {status}
            </Badge>
          );
        },
      },
      {
        accessorKey: "joined",
        header: ({ column }) => (
          <SortableHeader
            label="Joined"
            onToggle={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm text-muted-foreground">
            {formatJoined(row.original.joined)}
          </span>
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const member = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Open actions for ${member.name}`}
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuLabel>Actions</DropdownMenuLabel>
                  <DropdownMenuItem>
                    <Eye className="size-4" />
                    View
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <Pencil className="size-4" />
                    Edit role
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={member.role === "Owner"}
                    className="text-destructive focus:text-destructive [&_svg]:text-destructive"
                  >
                    <Trash2 className="size-4" />
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    []
  );

  const table = useReactTable({
    data: MEMBERS as TeamMember[],
    columns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const handleSearch = (value: string) => {
    setSearch(value);
    table.getColumn("name")?.setFilterValue(value);
  };

  const isInviteValid =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail) && inviteRole !== "";

  const handleSendInvite = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isInviteValid) return;
    setInviteOpen(false);
    setInviteEmail("");
    setInviteRole("");
  };

  const filteredCount = table.getFilteredRowModel().rows.length;

  return (
    <>
      <DashboardHeader section="Team" />

      <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
        {/* Title + invite */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Team members
              </h1>
              <Badge variant="secondary" className="font-semibold">
                {totalMembers}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Manage who has access to your Grovia workspace and what they can
              do.
            </p>
          </div>

          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild>
              <Button className="w-full sm:w-auto">
                <UserPlus className="size-4" />
                Invite member
              </Button>
            </DialogTrigger>
            <DialogContent>
              <form onSubmit={handleSendInvite}>
                <DialogHeader>
                  <DialogTitle>Invite a teammate</DialogTitle>
                  <DialogDescription>
                    Send an invitation by email. They&apos;ll get a link to join
                    your workspace.
                  </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-5">
                  <div className="grid gap-2">
                    <Label htmlFor="invite-email">Email address</Label>
                    <Input
                      id="invite-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="name@company.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="invite-role">Role</Label>
                    <Select
                      value={inviteRole}
                      onValueChange={(value) =>
                        setInviteRole(value as MemberRole)
                      }
                    >
                      <SelectTrigger id="invite-role">
                        <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS.map((role) => (
                          <SelectItem key={role} value={role}>
                            {role}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <DialogFooter>
                  <DialogClose asChild>
                    <Button type="button" variant="outline">
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button type="submit" disabled={!isInviteValid}>
                    <MailPlus className="size-4" />
                    Send invite
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Total members"
            value={totalMembers}
            icon={<Users className="size-5 text-foreground" />}
            accentClassName="bg-secondary"
          />
          <StatCard
            label="Active"
            value={activeMembers}
            icon={<CheckCircle2 className="size-5 text-success" />}
            accentClassName="bg-success/15"
          />
          <StatCard
            label="Pending invites"
            value={pendingInvites}
            icon={<Clock className="size-5 text-highlight-foreground" />}
            accentClassName="bg-highlight/50"
          />
        </div>

        {/* Members table */}
        <Card>
          <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
            <div className="space-y-1">
              <CardTitle className="text-lg">All members</CardTitle>
              <CardDescription>
                {filteredCount} of {totalMembers} members
              </CardDescription>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search by name…"
                aria-label="Search members by name"
                value={search}
                onChange={(e) => handleSearch(e.target.value)}
                className="h-10 pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-xl border border-border/60">
              <Table>
                <TableHeader>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <TableRow
                      key={headerGroup.id}
                      className="bg-secondary/40 hover:bg-secondary/40"
                    >
                      {headerGroup.headers.map((header) => (
                        <TableHead
                          key={header.id}
                          className={cn(
                            "whitespace-nowrap",
                            header.column.id === "actions" && "text-right"
                          )}
                        >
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
                  {table.getRowModel().rows.length ? (
                    table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id}>
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={columns.length}
                        className="h-28 text-center text-sm text-muted-foreground"
                      >
                        No members match &ldquo;{search}&rdquo;.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
