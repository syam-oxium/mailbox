"use client";

import * as React from "react";

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

const TOTAL_PAGES = 10;

export default function PaginationDemo() {
  const [page, setPage] = React.useState(4);

  const goTo = (next: number) => {
    setPage(Math.min(Math.max(next, 1), TOTAL_PAGES));
  };

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-3">
      <Pagination>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              href="#"
              disabled={page === 1}
              onClick={(event) => {
                event.preventDefault();
                goTo(page - 1);
              }}
            />
          </PaginationItem>

          <PaginationItem>
            <PaginationLink
              href="#"
              isActive={page === 1}
              onClick={(event) => {
                event.preventDefault();
                goTo(1);
              }}
            >
              1
            </PaginationLink>
          </PaginationItem>

          <PaginationItem>
            <PaginationEllipsis />
          </PaginationItem>

          {[page - 1, page, page + 1]
            .filter((value) => value > 1 && value < TOTAL_PAGES)
            .map((value) => (
              <PaginationItem key={value}>
                <PaginationLink
                  href="#"
                  isActive={value === page}
                  onClick={(event) => {
                    event.preventDefault();
                    goTo(value);
                  }}
                >
                  {value}
                </PaginationLink>
              </PaginationItem>
            ))}

          <PaginationItem>
            <PaginationEllipsis />
          </PaginationItem>

          <PaginationItem>
            <PaginationLink
              href="#"
              isActive={page === TOTAL_PAGES}
              onClick={(event) => {
                event.preventDefault();
                goTo(TOTAL_PAGES);
              }}
            >
              {TOTAL_PAGES}
            </PaginationLink>
          </PaginationItem>

          <PaginationItem>
            <PaginationNext
              href="#"
              disabled={page === TOTAL_PAGES}
              onClick={(event) => {
                event.preventDefault();
                goTo(page + 1);
              }}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>

      <p className="text-sm text-muted-foreground">
        Page {page} of {TOTAL_PAGES}
      </p>
    </div>
  );
}
