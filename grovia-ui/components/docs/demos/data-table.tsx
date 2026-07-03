"use client";

import * as React from "react";
import { type ColumnDef } from "@tanstack/react-table";

import {
  DataTable,
  DataTableColumnHeader,
} from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  status: "Active" | "Invited" | "Suspended";
}

const members: Member[] = [
  {
    id: "1",
    name: "Amara Okafor",
    email: "amara@grovia.dev",
    role: "Owner",
    status: "Active",
  },
  {
    id: "2",
    name: "Liam Chen",
    email: "liam@grovia.dev",
    role: "Engineer",
    status: "Active",
  },
  {
    id: "3",
    name: "Sofia Marino",
    email: "sofia@grovia.dev",
    role: "Designer",
    status: "Invited",
  },
  {
    id: "4",
    name: "Noah Patel",
    email: "noah@grovia.dev",
    role: "Analyst",
    status: "Active",
  },
  {
    id: "5",
    name: "Hana Kim",
    email: "hana@grovia.dev",
    role: "Support",
    status: "Suspended",
  },
];

const statusVariant: Record<
  Member["status"],
  "default" | "secondary" | "outline"
> = {
  Active: "default",
  Invited: "secondary",
  Suspended: "outline",
};

const columns: ColumnDef<Member>[] = [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Name" />
    ),
    cell: ({ row }) => (
      <span className="font-medium text-foreground">
        {row.getValue("name")}
      </span>
    ),
  },
  {
    accessorKey: "email",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Email" />
    ),
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.getValue("email")}</span>
    ),
  },
  {
    accessorKey: "role",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Role" />
    ),
  },
  {
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => {
      const status = row.getValue<Member["status"]>("status");
      return <Badge variant={statusVariant[status]}>{status}</Badge>;
    },
  },
];

export default function DataTableDemo() {
  return (
    <div className="w-full max-w-2xl">
      <DataTable
        columns={columns}
        data={members}
        searchKey="name"
        searchPlaceholder="Search members..."
      />
    </div>
  );
}
