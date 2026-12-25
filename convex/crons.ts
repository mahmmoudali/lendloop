import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "retry stale automation events",
  { minutes: 5 },
  internal.outbox.sweepStale,
  {},
);

export default crons;
