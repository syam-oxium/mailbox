"use client";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type InvoiceStatus = "Paid" | "Pending" | "Overdue";

interface Invoice {
  id: string;
  client: string;
  status: InvoiceStatus;
  amount: string;
}

const statusVariant: Record<
  InvoiceStatus,
  "success" | "warning" | "destructive"
> = {
  Paid: "success",
  Pending: "warning",
  Overdue: "destructive",
};

const invoices: Invoice[] = [
  { id: "INV-1042", client: "Northwind Studio", status: "Paid", amount: "$1,250.00" },
  { id: "INV-1043", client: "Acme Logistics", status: "Pending", amount: "$540.00" },
  { id: "INV-1044", client: "Meadow & Co.", status: "Overdue", amount: "$2,180.00" },
  { id: "INV-1045", client: "Bright Labs", status: "Paid", amount: "$890.00" },
];

export default function TableDemo() {
  return (
    <div className="w-full max-w-2xl rounded-lg border border-border bg-card p-2">
      <Table>
        <TableCaption>A summary of your most recent invoices.</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[120px]">Invoice</TableHead>
            <TableHead>Client</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoices.map((invoice) => (
            <TableRow key={invoice.id}>
              <TableCell className="font-medium">{invoice.id}</TableCell>
              <TableCell>{invoice.client}</TableCell>
              <TableCell>
                <Badge variant={statusVariant[invoice.status]}>
                  {invoice.status}
                </Badge>
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {invoice.amount}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
