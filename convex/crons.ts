import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "downgrade expired subscriptions",
  { hourUTC: 4, minuteUTC: 15 },
  internal.billing.downgradeExpiredCron,
);

export default crons;
