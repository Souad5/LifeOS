import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";

/** The rows-per-page choices every table offers. */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

/**
 * The page buttons to show: always the first and last page and the pages next to the current one, with "gap"
 * where pages are skipped. E.g. page 6 of 20 -> 1 … 5 6 7 … 20. Short lists show every page.
 */
export function pageItems(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i);
  const keep = new Set([0, pages - 1, page - 1, page, page + 1]);
  // Near either end, show a few more so the control doesn't jump in width.
  if (page <= 2) [1, 2, 3].forEach((p) => keep.add(p));
  if (page >= pages - 3) [pages - 2, pages - 3, pages - 4].forEach((p) => keep.add(p));
  const sorted = [...keep].filter((p) => p >= 0 && p < pages).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    // A gap that would hide a single page just shows that page instead.
    if (prev !== undefined && p - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && p - prev > 2) out.push("gap");
    out.push(p);
  });
  return out;
}

/**
 * Pager for a table: "Showing 1-25 of 143", a rows-per-page choice, and first / previous / numbered /
 * next / last buttons. `page` is 0-based. Page numbers show from the md breakpoint up; on a phone it shows
 * "Page 2 of 6" between the arrows.
 */
export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  sizes = PAGE_SIZES,
}: {
  page: number;
  pageSize: number;
  /** Rows after search and filters. */
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  sizes?: readonly number[];
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  const options = [...new Set([...sizes, pageSize])]
    .sort((a, b) => a - b)
    .map((n) => ({ value: String(n), label: String(n) }));
  const atStart = page <= 0;
  const atEnd = page >= pages - 1;

  return (
    <div className="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground">
        <p aria-live="polite" className="tabular-nums">
          Showing {from}–{to} of {total}
        </p>
        <div className="flex items-center gap-2">
          <span id="rows-per-page-label">Rows per page</span>
          <div className="w-20">
            <SelectField
              aria-labelledby="rows-per-page-label"
              value={String(pageSize)}
              onValueChange={(v) => onPageSizeChange(Number(v))}
              options={options}
            />
          </div>
        </div>
      </div>

      <nav aria-label="Pagination" className="flex items-center justify-between gap-1 sm:justify-end">
        <Button
          variant="outline"
          size="icon"
          className="hidden sm:inline-flex"
          aria-label="First page"
          onClick={() => onPageChange(0)}
          disabled={atStart}
        >
          <ChevronsLeft aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous page"
          onClick={() => onPageChange(page - 1)}
          disabled={atStart}
        >
          <ChevronLeft aria-hidden />
        </Button>

        <p className="px-2 tabular-nums text-muted-foreground md:hidden" aria-live="polite">
          Page {page + 1} of {pages}
        </p>
        <ul className="hidden items-center gap-1 md:flex">
          {pageItems(page, pages).map((item, i) =>
            item === "gap" ? (
              <li key={`gap-${i}`} aria-hidden className="w-6 text-center text-muted-foreground">
                …
              </li>
            ) : (
              <li key={item}>
                <Button
                  variant={item === page ? "default" : "ghost"}
                  size="icon"
                  className="tabular-nums"
                  aria-label={`Page ${item + 1}`}
                  aria-current={item === page ? "page" : undefined}
                  onClick={() => onPageChange(item)}
                >
                  {item + 1}
                </Button>
              </li>
            ),
          )}
        </ul>

        <Button
          variant="outline"
          size="icon"
          aria-label="Next page"
          onClick={() => onPageChange(page + 1)}
          disabled={atEnd}
        >
          <ChevronRight aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="hidden sm:inline-flex"
          aria-label="Last page"
          onClick={() => onPageChange(pages - 1)}
          disabled={atEnd}
        >
          <ChevronsRight aria-hidden />
        </Button>
      </nav>
    </div>
  );
}
