import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Header,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, GripVertical } from "lucide-react";
import { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, TablePagination } from "./table-pagination";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    /** Classes for the header and cells, e.g. "hidden md:table-cell" to drop a column on phones. */
    className?: string;
    /** Visible header text for screen readers when the header is icon-only. */
    srLabel?: string;
    /** Stays put at the end and has no drag handle (e.g. the row-actions column). */
    fixed?: boolean;
    /** Name used in the "Move … column" handle. Defaults to the column id. */
    title?: string;
  }
}

interface Props<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  /** Accessible name for the table. Also keys the remembered column order. */
  label: string;
  /** Rows per page to start with when the user has not chosen one. Defaults to 25. */
  pageSize?: number;
  initialSort?: SortingState;
  getRowId?: (row: T) => string;
  /**
   * Everything a row can be found by, as plain text (names, formatted amounts, dates...).
   * Defaults to the values of the sortable columns. Typing several words matches rows containing all of them.
   */
  searchText?: (row: T) => string;
  /** The search words typed in the page's TableToolbar. Rows must contain all of them. */
  search?: string;
}

const storeKey = (label: string) => `datatable-order:${label}`;
const sizeKey = (label: string) => `datatable-size:${label}`;

/** The rows-per-page the user picked last time for this table, if it is still one of the choices. */
function loadSize(label: string, fallback: number): number {
  try {
    const n = Number(window.localStorage.getItem(sizeKey(label)));
    if ((PAGE_SIZES as readonly number[]).includes(n)) return n;
  } catch {
    // Storage can be blocked; the default is fine.
  }
  return fallback;
}

/** The saved column order, if it still matches this table's columns. */
function loadOrder(label: string, ids: string[]): string[] {
  try {
    const raw = window.localStorage.getItem(storeKey(label));
    const saved: unknown = raw ? JSON.parse(raw) : null;
    if (
      Array.isArray(saved) &&
      saved.length === ids.length &&
      saved.every((id) => typeof id === "string" && ids.includes(id))
    ) {
      return saved as string[];
    }
  } catch {
    // Storage can be blocked; the default order is fine.
  }
  return ids;
}

function SortableHead<T>({ header }: { header: Header<T, unknown> }) {
  const { column } = header;
  const meta = column.columnDef.meta;
  const fixed = meta?.fixed ?? false;
  const sortable = useSortable({ id: column.id, disabled: fixed });
  const sorted = column.getIsSorted();
  const right = meta?.className?.includes("text-right");
  return (
    <TableHead
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
        zIndex: sortable.isDragging ? 1 : undefined,
      }}
      className={cn("px-3", meta?.className, sortable.isDragging && "relative bg-muted shadow-md")}
      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
    >
      <span className={cn("inline-flex items-center gap-0.5", right && "flex-row-reverse")}>
        {!fixed && (
          <button
            type="button"
            ref={sortable.setActivatorNodeRef}
            {...sortable.attributes}
            {...sortable.listeners}
            aria-label={`Move ${meta?.title ?? column.id} column`}
            className="hidden size-6 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing md:inline-flex"
          >
            <GripVertical className="size-3.5" aria-hidden />
          </button>
        )}
        {header.isPlaceholder ? null : column.getCanSort() ? (
          <button
            type="button"
            onClick={column.getToggleSortingHandler()}
            className={cn(
              "inline-flex min-h-8 items-center gap-1 rounded px-1 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              right && "flex-row-reverse",
            )}
          >
            {flexRender(column.columnDef.header, header.getContext())}
            {sorted === "asc" ? (
              <ArrowUp className="size-3.5" aria-hidden />
            ) : sorted === "desc" ? (
              <ArrowDown className="size-3.5" aria-hidden />
            ) : (
              <ArrowUpDown className="size-3.5 opacity-40" aria-hidden />
            )}
          </button>
        ) : (
          flexRender(column.columnDef.header, header.getContext())
        )}
      </span>
    </TableHead>
  );
}

/**
 * Sortable, paged table built on TanStack Table. Click a header to sort; on larger screens drag the grip
 * (or focus it and use the keyboard) to reorder columns, and the order is remembered on this device.
 * Columns choose their own responsive visibility through `meta.className`.
 */
export function DataTable<T>({
  data,
  columns,
  label,
  pageSize = DEFAULT_PAGE_SIZE,
  initialSort = [],
  getRowId,
  searchText,
  search = "",
}: Props<T>) {
  const ids = columns.map((c) => c.id!);
  const movable = columns.filter((c) => !c.meta?.fixed).map((c) => c.id!);
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const [order, setOrder] = useState<string[]>(() => loadOrder(label, ids));
  const columnOrder = [
    ...order.filter((id) => !columns.find((c) => c.id === id)?.meta?.fixed),
    ...ids.filter((id) => columns.find((c) => c.id === id)?.meta?.fixed),
  ];

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnOrder, globalFilter: search },
    onSortingChange: setSorting,
    globalFilterFn: (row, _columnId, value: string) => {
      const text = (
        searchText
          ? searchText(row.original)
          : columns.map((c) => String(row.getValue(c.id!) ?? "")).join(" ")
      ).toLowerCase();
      return value
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => text.includes(word));
    },
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: loadSize(label, pageSize) } },
  });
  const matches = table.getFilteredRowModel().rows.length;
  const searching = search.trim() !== "";
  const { pageIndex: page, pageSize: size } = table.getState().pagination;
  const changeSize = (n: number) => {
    table.setPageSize(n);
    table.setPageIndex(0);
    try {
      window.localStorage.setItem(sizeKey(label), String(n));
    } catch {
      // Not remembered, still applied for this visit.
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = columnOrder.indexOf(String(active.id));
    const to = columnOrder.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const next = arrayMove(columnOrder, from, to);
    setOrder(next);
    try {
      window.localStorage.setItem(storeKey(label), JSON.stringify(next));
    } catch {
      // Not remembered, still reordered for this visit.
    }
  };

  return (
    <div className="space-y-3">
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <Table aria-label={label}>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id} className="bg-muted/50 hover:bg-muted/50">
                    <SortableContext
                      items={columnOrder.filter((id) => movable.includes(id))}
                      strategy={horizontalListSortingStrategy}
                    >
                      {hg.headers.map((h) => (
                        <SortableHead key={h.id} header={h} />
                      ))}
                    </SortableContext>
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {searching && matches === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={columns.length}
                      className="px-3 py-8 text-center text-muted-foreground"
                    >
                      Nothing matches “{search.trim()}”.
                    </TableCell>
                  </TableRow>
                )}
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className={cn("px-3", cell.column.columnDef.meta?.className)}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DndContext>
        </div>
      </div>
      {searching && matches > 0 && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {matches} of {data.length} shown
        </p>
      )}
      {matches > Math.min(size, PAGE_SIZES[0]) && (
        <TablePagination
          page={page}
          pageSize={size}
          total={matches}
          onPageChange={(p) => table.setPageIndex(p)}
          onPageSizeChange={changeSize}
        />
      )}
    </div>
  );
}
