import type { GoalDto } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { applyOptimistic, mapList, settle } from "@/lib/optimistic";
import { addMilestone, deleteMilestone, updateGoal, updateMilestone } from "./goals-api";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");

/** Milestones, a progress update for the goal's one method, and explicit completion. */
export function GoalDetail({ goal }: { goal: GoalDto }) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["goals"] });
  const [title, setTitle] = useState("");
  const [value, setValue] = useState(
    String(goal.progressMethod === "manual" ? goal.manualPercent : goal.currentValue),
  );

  const add = useMutation({
    mutationFn: () => addMilestone(goal.id, { title }),
    onSuccess: () => {
      setTitle("");
      refresh();
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationKey: ["goals", "milestone"],
    mutationFn: (v: { id: string; done: boolean }) =>
      updateMilestone(goal.id, v.id, { status: v.done ? "completed" : "open" }),
    // The milestone ticks at once; the goal's progress figure follows from the server a moment later.
    onMutate: (v) =>
      applyOptimistic(qc, ["goals"], (d) =>
        mapList<GoalDto>(d, (all) =>
          all.map((g) =>
            g.id === goal.id
              ? {
                  ...g,
                  milestones: g.milestones.map((m) =>
                    m.id === v.id ? { ...m, status: v.done ? "completed" : "open" } : m,
                  ),
                }
              : g,
          ),
        ),
      ),
    onError: (e, _v, rollback) => {
      rollback?.();
      fail(e);
    },
    onSettled: () => settle(qc, ["goals", "milestone"], ["goals"]),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteMilestone(goal.id, id),
    onSuccess: refresh,
    onError: fail,
  });
  const progress = useMutation({
    mutationFn: () =>
      updateGoal(
        goal.id,
        goal.progressMethod === "manual" ? { manualPercent: Number(value) } : { currentValue: Number(value) },
      ),
    onSuccess: () => {
      toast.success("Progress updated");
      refresh();
    },
    onError: fail,
  });
  const status = useMutation({
    mutationFn: (s: "completed" | "in_progress") => updateGoal(goal.id, { status: s }),
    onSuccess: (_g, s) => {
      toast.success(s === "completed" ? "Goal completed" : "Goal reopened");
      refresh();
    },
    onError: fail,
  });

  const unit = goal.unit ?? "units";
  const done = goal.status === "completed";

  return (
    <div className="space-y-6">
      <section aria-label="Milestones" className="space-y-3">
        <h3 className="text-sm font-medium">Milestones</h3>
        {goal.milestones.length === 0 && <p className="text-sm text-muted-foreground">No milestones yet.</p>}
        <ul className="space-y-1">
          {goal.milestones.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2">
              <div className="flex min-h-11 items-center gap-2 md:min-h-9">
                <Checkbox
                  id={`ms-${m.id}`}
                  checked={m.status === "completed"}
                  onCheckedChange={(c) => toggle.mutate({ id: m.id, done: c === true })}
                />
                <Label
                  htmlFor={`ms-${m.id}`}
                  className={
                    m.status === "completed"
                      ? "font-normal text-muted-foreground line-through"
                      : "font-normal"
                  }
                >
                  {m.title}
                </Label>
                {m.dueDate && <span className="text-xs text-muted-foreground">due {m.dueDate}</span>}
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove milestone ${m.title}`}
                onClick={() => remove.mutate(m.id)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) add.mutate();
          }}
        >
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="new-milestone">New milestone</Label>
            <Input
              id="new-milestone"
              placeholder="e.g. Finish chapter 1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <Button variant="raised" type="submit" loading={add.isPending} disabled={!title.trim()}>
            <Plus aria-hidden /> Add milestone
          </Button>
        </form>
        {goal.progressMethod !== "milestones" && (
          <p className="text-xs text-muted-foreground">
            This goal's progress is {goal.progressMethod === "manual" ? "set manually" : "a number to reach"},
            so milestones are a checklist and don't change it.
          </p>
        )}
      </section>

      {goal.progressMethod !== "milestones" && (
        <section aria-label="Progress" className="space-y-2">
          <h3 className="text-sm font-medium">Progress</h3>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (value !== "" && Number(value) >= 0) progress.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="progress-value">
                {goal.progressMethod === "manual" ? "Progress (%)" : `Current value (${unit})`}
              </Label>
              <Input
                id="progress-value"
                type="number"
                min={0}
                max={goal.progressMethod === "manual" ? 100 : undefined}
                className="w-40"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline" loading={progress.isPending}>
              Update progress
            </Button>
          </form>
        </section>
      )}

      <div className="flex justify-end border-t pt-4">
        {done ? (
          <Button variant="outline" loading={status.isPending} onClick={() => status.mutate("in_progress")}>
            Reopen goal
          </Button>
        ) : (
          <Button loading={status.isPending} onClick={() => status.mutate("completed")}>
            Mark goal completed
          </Button>
        )}
      </div>
    </div>
  );
}
