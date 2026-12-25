"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Category, Condition } from "@/convex/validators";
import { CATEGORY_LABELS, CONDITION_LABELS, options } from "@/lib/labels";
import { useToday } from "@/lib/time";
import { useSubmit } from "@/lib/use-submit";
import { RemoveToolButton } from "./remove-tool-button";
import { ToolCard, ToolGrid } from "./tool-card";
import {
  Button,
  Dialog,
  EmptyState,
  ErrorNote,
  Field,
  inputClass,
  Loading,
  PageHeader,
} from "./ui";

type MyTool = FunctionReturnType<typeof api.tools.listMine>[number];

export function ListingsView() {
  const today = useToday();
  const tools = useQuery(api.tools.listMine, { today });
  const [editing, setEditing] = useState<MyTool | "new" | null>(null);

  return (
    <>
      <PageHeader title="My listings">
        <Button onClick={() => setEditing("new")}>List a tool</Button>
      </PageHeader>
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <EmptyState title="You haven’t listed anything">
          Start with the tool you use least.
        </EmptyState>
      ) : (
        <ToolGrid>
          {tools.map((tool) => (
            <ToolCard
              key={tool._id}
              tool={tool}
              today={today}
              actions={
                <>
                  <Button variant="secondary" onClick={() => setEditing(tool)}>
                    Edit<span className="sr-only"> {tool.name}</span>
                  </Button>
                  <RemoveToolButton tool={tool} />
                </>
              }
            />
          ))}
        </ToolGrid>
      )}
      {editing && (
        <ToolDialog
          tool={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function ToolDialog({
  tool,
  onClose,
}: {
  tool: MyTool | null;
  onClose: () => void;
}) {
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const { submit, pending, error } = useSubmit();

  return (
    <Dialog title={tool ? "Edit listing" : "List a tool"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const fields = {
            name: String(form.get("name")),
            category: form.get("category") as Category,
            condition: form.get("condition") as Condition,
            description: String(form.get("description")),
          };
          const done = await submit(() =>
            tool
              ? updateTool({ toolId: tool._id, ...fields })
              : createTool(fields),
          );
          if (done) onClose();
        }}
      >
        <Field label="Name">
          {(id) => (
            <input
              id={id}
              name="name"
              required
              minLength={2}
              maxLength={80}
              defaultValue={tool?.name}
              className={inputClass}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            {(id) => (
              <select
                id={id}
                name="category"
                defaultValue={tool?.category}
                className={inputClass}
              >
                {options(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Condition">
            {(id) => (
              <select
                id={id}
                name="condition"
                defaultValue={tool?.condition ?? "good"}
                className={inputClass}
              >
                {options(CONDITION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label="Short description">
          {(id) => (
            <textarea
              id={id}
              name="description"
              required
              maxLength={500}
              rows={3}
              defaultValue={tool?.description}
              className={inputClass}
            />
          )}
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={pending}>
            {tool ? "Save changes" : "Add to the board"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
