import { z } from "zod";
import { modulePermissions } from "./platform/registry";
export type Doc = {
  id: string;
  userId: string;
  type: string;
  version: string;
  _etag?: string;
  [key: string]: any;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/);
const text = z.string().trim().min(1).max(300);
const criterion = z
  .object({ id, label: text, met: z.boolean().default(false) })
  .strict();
export const schemas = {
  goal: z
    .object({
      id: id.optional(),
      title: text,
      description: z.string().max(4000).default(""),
      status: z.enum(["active", "paused", "completed"]).default("active"),
      successCriteria: z.string().max(3000).default(""),
      criteria: z.array(criterion).max(50).default([]),
    })
    .strict(),
  milestone: z
    .object({
      id: id.optional(),
      goalId: id,
      title: text,
      order: z.number().int().min(0),
      criteria: z.array(criterion).max(50).default([]),
    })
    .strict(),
  unit: z
    .object({
      id: id.optional(),
      goalId: id,
      milestoneId: id,
      title: text,
      order: z.number().int().min(0),
      durationMinutes: z.number().int().min(5).max(240).default(30),
      required: z.boolean().default(true),
      prerequisites: z.array(id).max(30).default([]),
      criteria: z.array(criterion).max(50).default([]),
    })
    .strict(),
  event: z
    .object({
      id: id.optional(),
      title: text,
      start: z.iso.datetime({ offset: true }),
      end: z.iso.datetime({ offset: true }),
      timezone: z.string().max(80),
      endTimezone: z.string().max(80).optional(),
      location: z.string().max(500).default(""),
      goalId: id.optional(),
      learningUnitId: id.optional(),
      notes: z.string().max(3000).default(""),
    })
    .strict(),
  schedule: z
    .object({
      id: id.optional(),
      title: text,
      goalId: id.optional(),
      learningUnitId: id.optional(),
      weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
      localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      firstDate: z.iso.date(),
      lastDate: z.iso.date().optional(),
      timezone: z.string().max(80),
      durationMinutes: z.number().int().min(5).max(240),
      location: z.string().max(500).default(""),
    })
    .strict(),
  preparation: z
    .object({
      id: id.optional(),
      eventId: id,
      title: text,
      dueDate: z.iso.date(),
      completed: z.boolean().default(false),
    })
    .strict(),
  update: z
    .object({
      goalId: id,
      milestoneId: id,
      learningUnitId: id,
      occurrenceId: id.optional(),
      expectedUnitVersion: z.string().min(1).max(100),
      kind: z.enum([
        "started",
        "partial",
        "completed",
        "skipped",
        "blocked",
        "unblocked",
        "correction",
      ]),
      occurredAt: z.iso.datetime({ offset: true }),
      durationMinutes: z.number().int().min(0).max(1440).optional(),
      summary: z.string().trim().min(1).max(4000),
      evidence: z
        .array(
          z
            .object({
              criterionId: id,
              result: z.enum(["met", "not_met"]),
              note: z.string().max(2000).optional(),
            })
            .strict(),
        )
        .max(50)
        .default([]),
      nextAction: z.string().max(2000).optional(),
      correctsUpdateId: id.optional(),
      replacementKind: z
        .enum([
          "started",
          "partial",
          "completed",
          "skipped",
          "blocked",
          "unblocked",
        ])
        .optional(),
    })
    .strict(),
  milestoneUpdate: z
    .object({
      goalId: id,
      milestoneId: id,
      expectedMilestoneVersion: z.string().min(1),
      kind: z.enum(["note", "blocked", "unblocked", "criteria"]),
      summary: z.string().min(1).max(4000),
      criteriaResults: z
        .array(z.object({ criterionId: id, met: z.boolean() }).strict())
        .max(50)
        .default([]),
    })
    .strict(),
  agent: z
    .object({
      name: text,
      goalIds: z
        .array(z.union([id, z.literal("*")]))
        .min(1)
        .max(50),
      permissions: z
        .array(
          z.enum([
            "learning:read",
            "learning:report",
            "milestone:report",
            "curriculum:propose",
            "assistant:read",
            "planning:propose",
            "planning:approve",
            "notifications:send",
            ...modulePermissions,
          ]),
        )
        .min(1),
    })
    .strict(),
};
export function required(doc: Doc | undefined, type?: string): Doc {
  if (!doc || (type && doc.type !== type))
    throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  return doc;
}
export function checkVersion(doc: Doc, version: unknown) {
  if (typeof version !== "string" || version !== doc.version)
    throw new ApiError(
      412,
      "STALE_VERSION",
      "Read current context and reconcile before retrying.",
    );
}
export function progress(goalId: string, docs: Doc[]) {
  const milestones = docs
    .filter((x) => x.type === "milestone" && x.goalId === goalId)
    .sort((a, b) => a.order - b.order)
    .map((m) => {
      const units = docs
        .filter((x) => x.type === "unit" && x.milestoneId === m.id)
        .sort((a, b) => a.order - b.order);
      const requiredUnits = units.filter((x) => x.required),
        completed = requiredUnits.filter(
          (x) => x.status === "completed",
        ).length;
      const defined = requiredUnits.length > 0 || (m.criteria || []).length > 0;
      const criteriaMet = (m.criteria || []).every((c: any) => c.met);
      return {
        ...m,
        units,
        completedUnits: completed,
        totalUnits: requiredUnits.length,
        progress: requiredUnits.length
          ? Math.round((completed / requiredUnits.length) * 100)
          : null,
        completed: defined && completed === requiredUnits.length && criteriaMet,
        blocked: Boolean(m.blocked) || units.some((x) => x.blocked),
      };
    });
  const units = milestones.flatMap((m) => m.units),
    completedUnits = units.filter(
      (x) => x.required && x.status === "completed",
    ).length,
    totalUnits = units.filter((x) => x.required).length;
  const nextUnit =
    units.find(
      (u) =>
        u.status !== "completed" &&
        !u.blocked &&
        u.prerequisites.every((p: string) =>
          units.some((v) => v.id === p && v.status === "completed"),
        ),
    ) || null;
  const goal = docs.find((x) => x.id === goalId);
  return {
    milestones,
    completedUnits,
    totalUnits,
    unitProgress: totalUnits
      ? Math.round((completedUnits / totalUnits) * 100)
      : null,
    completedMilestones: milestones.filter((x) => x.completed).length,
    totalMilestones: milestones.length,
    completed:
      milestones.length > 0 &&
      milestones.every((x) => x.completed) &&
      (goal?.criteria || []).every((c: any) => c.met),
    nextUnit,
  };
}
