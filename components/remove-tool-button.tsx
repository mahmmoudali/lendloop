"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useSubmit } from "@/lib/use-submit";
import { Button, ConfirmDialog } from "./ui";

export function RemoveToolButton({
  tool,
}: {
  tool: { _id: Id<"tools">; name: string };
}) {
  const removeTool = useMutation(api.tools.remove);
  const { submit, pending, error } = useSubmit();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Remove<span className="sr-only"> {tool.name}</span>
      </Button>
      {open && (
        <ConfirmDialog
          title={`Remove ${tool.name}?`}
          message="It disappears from the board, and pending requests for it are declined."
          confirmLabel="Remove listing"
          pending={pending}
          error={error}
          onClose={() => setOpen(false)}
          onConfirm={() => submit(() => removeTool({ toolId: tool._id }))}
        />
      )}
    </>
  );
}
