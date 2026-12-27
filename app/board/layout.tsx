import { auth } from "@clerk/nextjs/server";
import { BoardShell } from "@/components/board-shell";

export default async function BoardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Sends signed-out visitors to sign-in. The pages below hold no data of
  // their own: it all comes from Convex, which checks access on every call.
  await auth.protect();
  return <BoardShell>{children}</BoardShell>;
}
