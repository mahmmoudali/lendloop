"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import Link from "next/link";
import { buttonClass } from "./ui";

export function EnterButton() {
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal" forceRedirectUrl="/board">
          <button type="button" className={buttonClass()}>
            Sign in to lend or borrow
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href="/board" className={buttonClass()}>
          Open the board
        </Link>
      </Show>
    </>
  );
}
