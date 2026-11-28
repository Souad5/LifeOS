import { Search, X } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The bar above a table: search on the left (a fixed width on wider screens), and the page's filters beside it on
 * the right, always visible. On a phone the filters wrap onto their own lines under the search.
 * It sits outside the table so it stays put even when the current search or filters match nothing.
 */
export function TableToolbar({
  search,
  onSearch,
  label,
  placeholder,
  filters,
  activeFilters = 0,
  onClearFilters,
}: {
  search: string;
  onSearch: (v: string) => void;
  /** Accessible name of the search box. */
  label: string;
  placeholder: string;
  filters?: ReactNode;
  /** How many filters are narrowing the table right now (shown on the button). */
  activeFilters?: number;
  onClearFilters?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="relative w-full min-w-0 sm:w-80">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          data-slot="table-search"
          className="h-11 w-full rounded-md border bg-card pr-10 pl-9 text-base transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:h-9 md:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearch("")}
            aria-label="Clear search"
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {(filters || activeFilters > 0) && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          {filters}
          {activeFilters > 0 && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="min-h-11 rounded-md px-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none md:min-h-9"
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
