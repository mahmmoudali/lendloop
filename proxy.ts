import { clerkMiddleware } from "@clerk/nextjs/server";

// Makes the session available to the app. app/board/layout.tsx asks for a
// signed-in user, and the real access checks are in the Convex functions
// (convex/lib/functions.ts).
export default clerkMiddleware();

export const config = {
  matcher: [
    // Everything except Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
