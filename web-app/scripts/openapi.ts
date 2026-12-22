import { z } from "zod";
import { writeFileSync } from "node:fs";
import { schemas } from "../lib/model";
const components: Record<string, any> = {};
for (const [name, schema] of Object.entries(schemas))
  components[name] = z.toJSONSchema(schema, { target: "draft-2020-12" });
const doc = {
  type: "object",
  required: ["id", "type", "version"],
  properties: {
    id: { type: "string" },
    type: { type: "string" },
    version: { type: "string" },
  },
  additionalProperties: true,
};
components.Record = doc;
components.Error = {
  type: "object",
  required: ["error"],
  properties: {
    error: {
      type: "object",
      required: ["code", "message", "requestId"],
      properties: {
        code: { type: "string" },
        message: { type: "string" },
        requestId: { type: "string" },
        details: { type: "array", items: { type: "object" } },
      },
    },
  },
};
components.Progress = {
  type: "object",
  required: [
    "completedUnits",
    "totalUnits",
    "completedMilestones",
    "totalMilestones",
    "completed",
  ],
  properties: {
    completedUnits: { type: "integer" },
    totalUnits: { type: "integer" },
    completedMilestones: { type: "integer" },
    totalMilestones: { type: "integer" },
    completed: { type: "boolean" },
    nextUnit: {
      anyOf: [{ $ref: "#/components/schemas/Record" }, { type: "null" }],
    },
  },
  additionalProperties: true,
};
const paths: Record<string, any> = {};
function endpoint(
  path: string,
  method: string,
  summary: string,
  schema?: string,
  query: string[] = [],
  responseSchema: any = doc,
) {
  const parameters = [
    ...Array.from(path.matchAll(/\{([^}]+)\}/g), (m) => ({
      name: m[1],
      in: "path",
      required: true,
      schema: { type: "string" },
    })),
    ...query.map((name) => ({
      name,
      in: "query",
      required: true,
      schema: { type: "string" },
    })),
    ...(["post", "patch"].includes(method)
      ? [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: { type: "string", maxLength: 200 },
          },
        ]
      : []),
  ];
  paths[path] ??= {};
  paths[path][method] = {
    summary,
    security: [{ bearerAuth: [] }, { sessionCookie: [] }],
    parameters,
    ...(schema
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/" + schema },
              },
            },
          },
        }
      : {}),
    responses: {
      [method === "post" ? "201" : "200"]: {
        description: "Committed result",
        content: { "application/json": { schema: responseSchema } },
      },
      ...Object.fromEntries(
        [400, 401, 403, 404, 409, 412, 413, 422, 429, 500, 503].map((code) => [
          code,
          {
            description: "Structured API error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        ]),
      ),
    },
  };
}
for (const [plural, singular] of [
  ["goals", "goal"],
  ["milestones", "milestone"],
  ["units", "unit"],
  ["events", "event"],
  ["schedules", "schedule"],
  ["preparations", "preparation"],
] as const) {
  endpoint("/api/v1/" + plural, "post", "Create " + singular, singular);
  if (plural !== "schedules") {
    const name = singular + "Patch";
    components[name] = {
      ...components[singular],
      required: ["expectedVersion"],
      properties: {
        ...components[singular].properties,
        expectedVersion: { type: "string" },
      },
    };
    endpoint(
      "/api/v1/" + plural + "/{id}",
      "patch",
      "Update " + singular + " with current version",
      name,
    );
  }
}
endpoint(
  "/api/v1/goals",
  "get",
  "Assigned goals and derived progress",
  undefined,
  [],
  { type: "array", items: { $ref: "#/components/schemas/Progress" } },
);
endpoint(
  "/api/v1/goals/{id}",
  "get",
  "Goal and milestone detail",
  undefined,
  [],
  { $ref: "#/components/schemas/Progress" },
);
endpoint(
  "/api/v1/calendar",
  "get",
  "Bounded calendar; to is exclusive",
  undefined,
  ["from", "to", "timezone"],
  {
    type: "object",
    properties: {
      events: { type: "array", items: doc },
      preparations: { type: "array", items: doc },
      retrievedAt: { type: "string", format: "date-time" },
    },
  },
);
endpoint(
  "/api/v1/agent/context",
  "get",
  "Assigned curriculum, current versions, and next eligible unit",
  undefined,
  ["goalId"],
);
endpoint(
  "/api/v1/learning-updates",
  "post",
  "Commit an attributed learning report",
  "update",
  [],
  {
    type: "object",
    properties: {
      update: doc,
      unit: doc,
      progress: { $ref: "#/components/schemas/Progress" },
      nextUnit: { anyOf: [doc, { type: "null" }] },
    },
  },
);
endpoint(
  "/api/v1/completions",
  "post",
  "Completion convenience route using the same domain service",
  "update",
);
endpoint(
  "/api/v1/learning-updates",
  "get",
  "Paginated attributed reports",
  undefined,
  ["goalId"],
  {
    type: "object",
    properties: {
      items: { type: "array", items: doc },
      nextCursor: { type: ["string", "null"] },
    },
  },
);
paths["/api/v1/learning-updates"].get.parameters.push({
  name: "cursor",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 0 },
});
endpoint(
  "/api/v1/milestone-updates",
  "post",
  "Report milestone notes, blockers, or saved criteria",
  "milestoneUpdate",
);
endpoint(
  "/api/v1/assistant/briefing",
  "get",
  "Today, preparation over 14 days, progress and freshness",
  undefined,
  ["date", "timezone"],
);
components.CurriculumProposal = {
  type: "object",
  required: ["goalId", "summary", "proposedChanges"],
  properties: {
    goalId: { type: "string" },
    summary: { type: "string", maxLength: 4000 },
    proposedChanges: {
      type: "array",
      minItems: 1,
      maxItems: 30,
      items: {
        type: "object",
        required: ["entityType", "operation", "data"],
        properties: {
          entityType: { enum: ["goal", "milestone", "unit"] },
          entityId: { type: "string" },
          operation: { enum: ["create", "patch"] },
          data: { type: "object" },
        },
      },
    },
  },
};
endpoint(
  "/api/v1/curriculum-proposals",
  "post",
  "Propose curriculum changes without applying them",
  "CurriculumProposal",
);
components.Version = {
  type: "object",
  required: ["expectedVersion"],
  properties: { expectedVersion: { type: "string" } },
};
endpoint(
  "/api/v1/curriculum-proposals/{id}/apply",
  "post",
  "Owner applies reviewed curriculum changes",
  "Version",
);
components.WeeklyProposal = {
  type: "object",
  required: ["weekStart", "timezone"],
  properties: {
    weekStart: { type: "string", format: "date" },
    timezone: { type: "string" },
    summary: { type: "string" },
  },
};
components.WeeklyProposal.properties.suggestedSessions = {
  type: "array",
  maxItems: 20,
  items: { $ref: "#/components/schemas/event" },
};
components.WeeklyApproval = {
  ...components.Version,
  properties: {
    ...components.Version.properties,
    acceptConflicts: { type: "boolean" },
  },
};
endpoint(
  "/api/v1/weekly-plans/proposals",
  "post",
  "Propose a reviewable weekly plan",
  "WeeklyProposal",
);
endpoint(
  "/api/v1/weekly-plans/{id}/approve",
  "post",
  "Approve a plan using unchanged occurrence versions",
  "WeeklyApproval",
);
endpoint(
  "/api/v1/agents",
  "post",
  "Owner issues a scoped agent credential",
  "agent",
);
components.Revoke = {
  ...components.Version,
  required: ["expectedVersion", "revoked"],
  properties: {
    ...components.Version.properties,
    revoked: { type: "boolean" },
  },
};
endpoint(
  "/api/v1/agents/{id}",
  "patch",
  "Revoke an agent credential",
  "Revoke",
);
for (const path of [
  "agents",
  "schedules",
  "weekly-plans",
  "curriculum-proposals",
  "preparations",
])
  endpoint("/api/v1/" + path, "get", "Owner lists " + path, undefined, [], {
    type: "array",
    items: doc,
  });
components.Import = {
  type: "object",
  required: ["goal", "milestones", "units"],
  properties: {
    goal: { $ref: "#/components/schemas/goal" },
    milestones: {
      type: "array",
      maxItems: 20,
      items: { $ref: "#/components/schemas/milestone" },
    },
    units: {
      type: "array",
      maxItems: 60,
      items: {
        ...components.unit,
        properties: {
          ...components.unit.properties,
          status: { enum: ["completed", "not_started", "partial", "started"] },
          completionEvidence: { type: "string" },
        },
      },
    },
    source: { type: "object" },
  },
};
endpoint(
  "/api/v1/imports",
  "post",
  "Owner imports a private curriculum snapshot with evidenced completion",
  "Import",
);
components.SchedulePatch = {
  ...components.schedule,
  required: ["expectedVersion", "effectiveFrom"],
  properties: {
    ...components.schedule.properties,
    expectedVersion: { type: "string" },
    effectiveFrom: { type: "string", format: "date" },
  },
};
endpoint(
  "/api/v1/schedules/{id}",
  "patch",
  "Split and edit future occurrences while preserving completed history",
  "SchedulePatch",
);
components.Login = {
  type: "object",
  required: ["token"],
  properties: { token: { type: "string", minLength: 4, maxLength: 500 } },
};
endpoint(
  "/api/v1/auth/session",
  "post",
  "Exchange the private app password for a signed HttpOnly cookie",
  "Login",
);
paths["/api/v1/auth/session"].post.security = [];
paths["/api/v1/auth/session"].post.parameters = [];
paths["/api/v1/auth/session"].post.responses["200"] =
  paths["/api/v1/auth/session"].post.responses["201"];
delete paths["/api/v1/auth/session"].post.responses["201"];
endpoint("/api/v1/auth/session", "get", "Current authenticated session");
endpoint("/api/v1/auth/logout", "post", "Clear the browser session");
paths["/api/v1/auth/logout"].post.parameters = [];
paths["/api/v1/auth/logout"].post.responses["200"] =
  paths["/api/v1/auth/logout"].post.responses["201"];
delete paths["/api/v1/auth/logout"].post.responses["201"];
paths["/api/v1/health"] = {
  get: {
    summary: "Public non-sensitive service health",
    security: [],
    responses: { 200: { description: "Running application" } },
  },
};
components.EmailRequest = {
  type: "object",
  required: ["date", "timezone"],
  additionalProperties: false,
  properties: {
    date: { type: "string", format: "date" },
    timezone: { type: "string" },
  },
};
endpoint(
  "/api/v1/notifications/email",
  "post",
  "Send today's briefing to the fixed private recipient",
  "EmailRequest",
  [],
  {
    type: "object",
    properties: {
      id: { type: "string" },
      date: { type: "string", format: "date" },
      status: { enum: ["accepted", "pending", "retryable"] },
      operationId: { type: "string" },
      alreadySent: { type: "boolean" },
    },
  },
);
paths["/api/v1/notifications/email"].post.responses["200"] =
  paths["/api/v1/notifications/email"].post.responses["201"];
delete paths["/api/v1/notifications/email"].post.responses["201"];
paths["/api/v1/notifications/email"].post.responses["202"] = {
  description: "Delivery is already in progress",
};
endpoint(
  "/api/v1/notifications/status",
  "get",
  "Owner reads email configuration and recent acceptance status",
);
endpoint(
  "/api/v1/notifications/email/preview",
  "get",
  "Authenticated HTML preview without sending",
  undefined,
  ["date", "timezone"],
);
paths["/api/v1/notifications/email/preview"].get.responses["200"] = {
  description: "Rendered briefing email",
  content: { "text/html": { schema: { type: "string" } } },
};
writeFileSync(
  "../docs/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title: "Life Builder API", version: "0.1.0" },
      servers: [{ url: "/" }],
      paths,
      components: {
        schemas: components,
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer" },
          sessionCookie: { type: "apiKey", in: "cookie", name: "life_session" },
        },
      },
    },
    null,
    2,
  ) + "\n",
);
