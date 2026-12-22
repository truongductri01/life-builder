import type { z } from "zod";
import type { schemas, Doc } from "./model";
export type LearningReport = z.infer<typeof schemas.update>;
export type MilestoneReport = z.infer<typeof schemas.milestoneUpdate>;
export interface GoalContext {
  goal: Doc;
  milestones: Doc[];
  nextUnit: Doc | null;
  completedUnits: number;
  totalUnits: number;
  retrievedAt: string;
}
export interface ReportResult {
  update: Doc;
  unit: Doc;
  progress: Record<string, unknown>;
  nextUnit: Doc | null;
}
export class LifeApiClient {
  constructor(
    private url: string,
    private token: string,
  ) {}
  async request<T>(
    path: string,
    method = "GET",
    body?: unknown,
    key = crypto.randomUUID(),
  ): Promise<T> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await fetch(
        this.url.replace(/\/$/, "") + "/api/v1/" + path,
        {
          method,
          headers: {
            authorization: "Bearer " + this.token,
            ...(body
              ? { "content-type": "application/json", "idempotency-key": key }
              : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      const data = await response.json();
      if (response.ok) return data as T;
      if ((response.status === 429 || response.status >= 500) && attempt < 4) {
        await new Promise((r) =>
          setTimeout(r, Math.min(30000, 2000 * 2 ** attempt)),
        );
        continue;
      }
      throw Object.assign(
        new Error(data.error?.message || "API request failed."),
        { status: response.status, code: data.error?.code },
      );
    }
    throw new Error("API retry limit reached.");
  }
  context(goalId: string) {
    return this.request<GoalContext>(
      "agent/context?goalId=" + encodeURIComponent(goalId),
    );
  }
  report(body: LearningReport, key: string) {
    return this.request<ReportResult>("learning-updates", "POST", body, key);
  }
  milestone(body: MilestoneReport, key: string) {
    return this.request<{ update: Doc; milestone: Doc }>(
      "milestone-updates",
      "POST",
      body,
      key,
    );
  }
}
