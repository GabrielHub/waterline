import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("clear old usage counters", { hours: 24 }, internal.limits.clear, {});
export default crons;
