import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { BD_DISTRICTS, BD_DIVISIONS } from "@lifeos/shared";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BdMap, DISTRICT_COUNT } from "./bd-map";
import { canShareJpg, renderMapJpg, saveJpg, shareJpg } from "./travel-export";
import { listVisitedDistricts, markDistrictVisited, unmarkDistrictVisited } from "./travel-api";

const KEY = ["travel", "districts"] as const;
const ALL = "All";
const NAME_KEY = "travel-map-name";
const ALL_CODES: string[] = BD_DISTRICTS.map((d) => d.code);

export function TravelPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: listVisitedDistricts });
  const visited = useMemo(() => new Set(q.data?.codes ?? []), [q.data]);
  const [tab, setTab] = useState<string>(ALL);

  const toggle = useMutation({
    mutationFn: ({ code, on }: { code: string; on: boolean }) =>
      on ? markDistrictVisited(code) : unmarkDistrictVisited(code),
    onSuccess: (data) => qc.setQueryData(KEY, data),
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "Couldn't update that district");
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });

  const onToggle = (code: string, name: string) => {
    const on = !visited.has(code);
    // Update the screen at once; the server's answer replaces this when it arrives.
    qc.setQueryData(KEY, (cur: { codes: string[] } | undefined) => ({
      codes: on ? [...(cur?.codes ?? []), code] : (cur?.codes ?? []).filter((c) => c !== code),
    }));
    toggle.mutate({ code, on });
    if (on) toast.success(`${name} marked visited`);
  };

  // Building the JPG takes a moment, so the button shows a spinner; the result opens in a preview first.
  const [building, setBuilding] = useState(false);
  const [preview, setPreview] = useState<{ url: string; blob: Blob } | null>(null);
  // The name goes into the picture's title. It's remembered on this device.
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const buildPreview = async (ownerName: string) => {
    setBuilding(true);
    try {
      const blob = await renderMapJpg(visited, ownerName);
      setPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url: URL.createObjectURL(blob), blob };
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create the JPG");
    } finally {
      setBuilding(false);
    }
  };
  const openPreview = () => buildPreview(name.trim());
  const changeName = (value: string) => {
    setName(value);
    try {
      localStorage.setItem(NAME_KEY, value);
    } catch {
      // Storage can be blocked; the name still works for this visit.
    }
  };
  // Redraw the picture a moment after the name stops changing, while the preview is open.
  useEffect(() => {
    if (!preview) return;
    const t = setTimeout(() => void buildPreview(name.trim()), 500);
    return () => clearTimeout(t);
    // Only the name should trigger a redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  const closePreview = () => {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };
  const share = async () => {
    if (!preview) return;
    try {
      await shareJpg(preview.blob);
    } catch (e) {
      // Cancelling the share sheet is not an error.
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast.error("Couldn't share the map");
    }
  };

  const count = visited.size;
  const percent = Math.round((count / DISTRICT_COUNT) * 100);

  // "All" shows every district and dims nothing; a division dims the rest of the map.
  const selectedCodes: readonly string[] =
    tab === ALL ? ALL_CODES : (BD_DIVISIONS.find((d) => d.name === tab)?.codes ?? ALL_CODES);
  const focus = tab === ALL ? undefined : new Set<string>(selectedCodes);
  const shown = BD_DISTRICTS.filter((d) => selectedCodes.includes(d.code));
  const tabs: { name: string; codes: readonly string[] }[] = [{ name: ALL, codes: ALL_CODES }, ...BD_DIVISIONS];
  const divisionCount = (codes: readonly string[]) => codes.filter((c) => visited.has(c)).length;

  return (
    <>
      <PageHeader title="Travel map" description="Tap a district to mark it visited. Tap again to undo." />

      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.isPending && <Skeleton className="h-72 w-full" />}

      {q.data && (
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
              <p className="text-muted-foreground">
                <strong className="font-semibold text-foreground tabular-nums">{count}</strong> of {DISTRICT_COUNT}{" "}
                districts · <span className="tabular-nums">{percent}%</span>
              </p>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <Button variant="outline" size="sm" loading={building} onClick={() => void openPreview()}>
                  <Download className="size-3.5" aria-hidden />
                  Save as image
                </Button>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block size-2.5 rounded-sm bg-primary" aria-hidden /> Visited
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block size-2.5 rounded-sm bg-[var(--accent-soft)] ring-1 ring-border-strong" aria-hidden />
                  Not yet
                </span>
              </div>
            </div>
            <BdMap visited={visited} onToggle={onToggle} focus={focus} />
          </div>

          <section aria-label="Districts" className="space-y-3">
            <div role="tablist" aria-label="Divisions" className="flex flex-wrap gap-1.5">
              {tabs.map((d) => {
                const selected = tab === d.name;
                return (
                  <button
                    key={d.name}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(d.name)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {d.name}
                    <span className="ml-1.5 tabular-nums opacity-80">
                      {divisionCount(d.codes)}/{d.codes.length}
                    </span>
                  </button>
                );
              })}
            </div>

            <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
              {shown.map((d) => {
                const on = visited.has(d.code);
                return (
                  <li key={d.code}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onToggle(d.code, d.name)}
                      className={`flex min-h-8 w-full items-center gap-1.5 rounded-md border px-2 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                        on
                          ? "border-primary bg-[var(--accent-soft)] text-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`inline-block size-2.5 shrink-0 rounded-sm ${on ? "bg-primary" : "border border-border-strong"}`}
                      />
                      <span className="truncate">{d.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      <Dialog open={preview !== null} onOpenChange={(open) => !open && closePreview()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Your travel map</DialogTitle>
            <DialogDescription>
              {count} of {DISTRICT_COUNT} districts visited. Save it or share it with anyone.
            </DialogDescription>
          </DialogHeader>
          <Field label="Name on the picture" hint="Leave empty for a plain title.">
            {(p) => (
              <Input
                {...p}
                value={name}
                maxLength={60}
                placeholder="e.g. Souad AL Kabir"
                onChange={(e) => changeName(e.target.value)}
              />
            )}
          </Field>
          {preview && (
            <img
              src={preview.url}
              alt={`Travel map: ${count} of ${DISTRICT_COUNT} districts visited`}
              className="w-full rounded-lg border bg-white"
            />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={closePreview}>
              Close
            </Button>
            {preview && canShareJpg(preview.blob) && (
              <Button variant="outline" onClick={() => void share()}>
                <Share2 className="size-4" aria-hidden />
                Share
              </Button>
            )}
            <Button variant="raised" onClick={() => preview && saveJpg(preview.blob)}>
              <Download className="size-4" aria-hidden />
              Download JPG
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
