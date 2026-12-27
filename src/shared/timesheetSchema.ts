import { z } from "zod";

export const timesheetWeekSchema = z.object({
  weekStart: z.iso.date().refine(value => new Date(`${value}T12:00:00Z`).getUTCDay() === 1, "Week must start on Monday"),
  days: z.tuple([z.string().max(5000), z.string().max(5000), z.string().max(5000), z.string().max(5000), z.string().max(5000)]),
}).strict();

export const timesheetWeeksSchema = z.array(timesheetWeekSchema).max(520).default([]).superRefine((weeks, ctx) => {
  if (new Set(weeks.map(week => week.weekStart)).size !== weeks.length)
    ctx.addIssue({ code: "custom", message: "Duplicate timesheet weeks" });
  if (weeks.reduce((total, week) => total + week.days.join("").length, 0) > 500_000)
    ctx.addIssue({ code: "custom", message: "Timesheet notes exceed the text limit" });
});
