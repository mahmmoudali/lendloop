import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isBoard = createRouteMatcher(["/board(.*)"]);

// Sends signed-out visitors to sign-in. This is for convenience: the real
// access checks are in the Convex functions (convex/lib/functions.ts).
export default clerkMiddleware(async (auth, request) => {
  if (isBoard(request)) await auth.protect();
});

export const config = {
  matcher: [
    // Everything except Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
