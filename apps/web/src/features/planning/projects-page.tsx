import { PlanTabs } from "./plan-tabs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, FolderKanban } from "lucide-react";
import { useRef, useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { RowMenu } from "@/components/shared/row-menu";
import { Card, CardContent } from "@/components/ui/card";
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
      <PageHeader srOnlyTitle title="Projects" />
      <Card className="mb-6">
        <CardContent>
          <form
            className="flex flex-wrap items-start gap-3"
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
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(undefined);
                  }}
                  maxLength={200}
                />
              )}
            </Field>
            <Button variant="raised" type="submit" loading={add.isPending} className="sm:mt-5">
              <Plus className="size-4" aria-hidden /> Add project
            </Button>
          </form>
        </CardContent>
      </Card>
      {q.isPending && <Skeleton className="h-14" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.items.length === 0 && (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create a project to group related tasks."
        />
      )}
      {q.data && q.data.items.length > 0 && (
        <ul className="panel divide-y px-4">
          {q.data.items.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{p.name}</p>
                <p className="text-xs capitalize text-muted-foreground">{p.status}</p>
              </div>
              <RowMenu
                label={p.name}
                actions={[
                  { label: "Delete", icon: Trash2, destructive: true, onSelect: () => del.mutate(p.id) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
