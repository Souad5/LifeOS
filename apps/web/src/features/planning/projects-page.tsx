import { PlanTabs } from "./plan-tabs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Field, Input } from "@/components/ui/field";
import { ApiError } from "@/lib/api";
import { createProject, deleteProject, listProjects } from "./planning-api";

export function ProjectsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const key = useRef(crypto.randomUUID());
  const q = useQuery({ queryKey: ["projects"], queryFn: listProjects });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["projects"] });

  const add = useMutation({
    mutationFn: () => createProject({ name }, key.current),
    onSuccess: () => {
      setName("");
      toast.success("Project created");
      key.current = crypto.randomUUID();
      refresh();
    },
    onError: (e) => setError(e instanceof ApiError ? (e.fields?.name ?? e.message) : "Couldn't save."),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteProject(id),
    onSuccess: () => {
      toast.success("Project deleted");
      refresh();
    },
  });

  return (
    <>
      <PlanTabs />
      <PageHeader title="Projects" description="Group related tasks into a body of work." />
      <Card className="mb-6">
        <CardContent>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return setError("Required");
              setError(undefined);
              add.mutate();
            }}
          >
            <Field label="Project name" error={error} className="min-w-60 flex-1">
              {(p) => (
                <Input
                  {...p}
                  placeholder="e.g. Website redesign"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={200}
                />
              )}
            </Field>
            <Button type="submit" loading={add.isPending}>
              <Plus className="size-4" aria-hidden /> Add project
            </Button>
          </form>
        </CardContent>
      </Card>
      {q.isPending && <Skeleton className="h-14" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.items.length === 0 && (
        <EmptyState title="No projects yet" description="Create a project to group related tasks." />
      )}
      {q.data && q.data.items.length > 0 && (
        <ul className="divide-y divide-border rounded-(--radius-panel) border border-border bg-surface">
          {q.data.items.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{p.name}</p>
                <Badge variant="secondary" className="mt-1 capitalize">
                  {p.status}
                </Badge>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${p.name}`}
                onClick={() => del.mutate(p.id)}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
