"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { useSubmit } from "@/lib/use-submit";
import { Button, ErrorNote, Field, inputClass } from "./ui";

/** Shown once to people whose account has no name. */
export function NameForm() {
  const setName = useMutation(api.users.setName);
  const { submit, pending, error } = useSubmit();
  const [name, setNameValue] = useState("");
  return (
    <main className="mx-auto max-w-md px-4 py-24">
      <form
        className="space-y-4 rounded-2xl border border-line bg-surface p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(() => setName({ name }));
        }}
      >
        <div>
          <h1 className="text-xl font-semibold">
            What should neighbors call you?
          </h1>
          <p className="mt-1 text-sm text-muted">
            Other members only see your first name, next to your tools and
            requests.
          </p>
        </div>
        <Field label="Your name">
          {(id) => (
            <input
              id={id}
              required
              minLength={2}
              maxLength={40}
              autoComplete="name"
              value={name}
              onChange={(event) => setNameValue(event.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" disabled={pending}>
          Continue
        </Button>
      </form>
    </main>
  );
}
