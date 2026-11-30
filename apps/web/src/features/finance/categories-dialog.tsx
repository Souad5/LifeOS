import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { ApiError } from "@/lib/api";
import { createCategory, deleteCategory } from "./finance-api";
import { useCategories } from "./shared";

/** Add and remove income/expense categories. A category in use can't be deleted (the server says so). */
export function CategoriesManager() {
  const qc = useQueryClient();
  const q = useCategories();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [error, setError] = useState<string | undefined>();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance", "categories"] });
  const add = useMutation({
    mutationFn: () => createCategory({ name, kind }),
    onSuccess: () => {
      setName("");
      refresh();
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.fields?.name ?? e.message) : "Couldn't add the category"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Couldn't delete the category"),
  });
  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return setError("Required");
          setError(undefined);
          add.mutate();
        }}
      >
        <Field label="Category name" error={error}>
          {(p) => (
            <Input
              {...p}
              placeholder="e.g. Groceries"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label="Kind">
          {(p) => (
            <SelectField
              {...p}
              value={kind}
              onValueChange={(v) => setKind(v as typeof kind)}
              options={[
                { value: "expense", label: "Expense" },
                { value: "income", label: "Income" },
              ]}
            />
          )}
        </Field>
        <Button type="submit" loading={add.isPending} className="w-full sm:mt-5 sm:w-auto">
          Add category
        </Button>
      </form>
      <ul className="divide-y rounded-lg border text-sm">
        {q.data?.length === 0 && <li className="p-3 text-muted-foreground">No categories yet.</li>}
        {q.data?.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
            <span>
              {c.name} <span className="text-xs text-muted-foreground">· {c.kind}</span>
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete category ${c.name}`}
              onClick={() => remove.mutate(c.id)}
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
