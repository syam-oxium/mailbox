"use client";

import * as React from "react";
import {
  type Column,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

/** Default rows-per-page options offered by the pagination control. */
const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50];

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  /** Column id (accessorKey) to wire the search input against. */
  searchKey?: string;
  searchPlaceholder?: string;
  /** Initial rows per page. Defaults to 10. */
  pageSize?: number;
  /** Rows-per-page options shown in the pagination selector. */
  pageSizeOptions?: number[];
  className?: string;
}

function DataTable<TData, TValue>({
  columns,
  data,
  searchKey,
  searchPlaceholder = "Search...",
  pageSize = 10,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  className,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    []
  );

  const table = useReactTable({
    data,
    columns,
    initialState: {
      pagination: {
        pageSize,
      },
    },
    state: {
      sorting,
      columnFilters,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const searchColumn = searchKey ? table.getColumn(searchKey) : undefined;

  React.useEffect(() => {
    if (process.env.NODE_ENV !== "production" && searchKey && !searchColumn) {
      // eslint-disable-next-line no-console
      console.warn(
        `[DataTable] searchKey "${searchKey}" does not match any column id/accessorKey, ` +
          `so the search input will not render. Check that a column uses this id.`
      );
    }
  }, [searchKey, searchColumn]);

  return (
    <div className={cn("space-y-4", className)}>
      {searchColumn ? (
        <div className="flex items-center">
          <Input
            value={(searchColumn.getFilterValue() as string) ?? ""}
            onChange={(event) =>
              searchColumn.setFilterValue(event.target.value)
            }
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="max-w-sm"
          />
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/60 bg-card text-card-foreground shadow-card">
        <Table>
          <TableHeader className="bg-secondary/40">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} colSpan={header.colSpan}>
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
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                >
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
                  className="h-24 text-center text-muted-foreground"
                >
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <DataTablePagination table={table} pageSizeOptions={pageSizeOptions} />
    </div>
  );
}

interface DataTableColumnHeaderProps<TData, TValue>
  extends React.HTMLAttributes<HTMLDivElement> {
  column: Column<TData, TValue>;
  title: string;
}

function DataTableColumnHeader<TData, TValue>({
  column,
  title,
  className,
  ...props
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort()) {
    return (
      <div
        className={cn("text-sm font-medium text-muted-foreground", className)}
        {...props}
      >
        {title}
      </div>
    );
  }

  const sorted = column.getIsSorted();

  return (
    <div className={cn("flex items-center", className)} {...props}>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => column.toggleSorting(sorted === "asc")}
        className="-ml-3 h-8 rounded-lg px-3 text-sm font-medium text-muted-foreground data-[state=sorted]:text-foreground hover:text-foreground"
        data-state={sorted ? "sorted" : undefined}
        aria-label={
          sorted === "desc"
            ? `Sorted descending. Click to sort ascending. ${title}`
            : sorted === "asc"
              ? `Sorted ascending. Click to sort descending. ${title}`
              : `Not sorted. Click to sort ascending. ${title}`
        }
      >
        <span>{title}</span>
        {sorted === "desc" ? (
          <ArrowDown aria-hidden="true" />
        ) : sorted === "asc" ? (
          <ArrowUp aria-hidden="true" />
        ) : (
          <ArrowUpDown aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}

interface DataTablePaginationProps<TData> {
  table: ReturnType<typeof useReactTable<TData>>;
  pageSizeOptions?: number[];
}

function DataTablePagination<TData>({
  table,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
}: DataTablePaginationProps<TData>) {
  const { pageIndex, pageSize } = table.getState().pagination;
  const pageCount = table.getPageCount();
  const totalRows = table.getFilteredRowModel().rows.length;

  // Hide the pagination bar entirely when everything fits on a single page
  // and the page size can't be reduced further — avoids dead, always-disabled UI.
  const minPageSize = pageSizeOptions.length
    ? Math.min(...pageSizeOptions)
    : pageSize;
  if (pageCount <= 1 && totalRows <= minPageSize) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-4">
        <p
          className="text-sm text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          {totalRows} {totalRows === 1 ? "row" : "rows"} · Page{" "}
          {pageCount === 0 ? 0 : pageIndex + 1} of {pageCount}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Rows per page</span>
          <Select
            value={`${pageSize}`}
            onValueChange={(value) => table.setPageSize(Number(value))}
          >
            <SelectTrigger
              className="h-8 w-[4.5rem]"
              aria-label="Rows per page"
            >
              <SelectValue placeholder={`${pageSize}`} />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((option) => (
                <SelectItem key={option} value={`${option}`}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export { DataTable, DataTableColumnHeader, DataTablePagination };
