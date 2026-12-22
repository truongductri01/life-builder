# Daily email notifications

The authenticated notification API sends a clean HTML daily briefing and a plain-text alternative to one privately configured recipient. Both include an Open Life Builder link. The same fresh calendar/progress data powers Codex briefings and email; personal addresses and content are never committed to Git.

- POST /api/v1/notifications/email accepts date and timezone with a bearer/session credential and Idempotency-Key. It requires notifications:send and assistant:read and accepts only today's date in the configured timezone. Callers cannot choose a recipient or submit arbitrary email HTML.
- GET /api/v1/notifications/email/preview returns the authenticated HTML preview; date can be another day for review. This endpoint sends nothing.
- GET /api/v1/notifications/status returns owner-only configuration and recent acceptance status without exposing recipient addresses or message bodies.

Email includes preparation tasks and due dates, today's commitments, upcoming events, goal progress, next learning steps, and the app link. HTML values are escaped, layouts use email-compatible inline styles, and user engagement tracking is disabled.

## Setup

Azure Communication Services uses an Azure-managed sending domain, so a separately owned domain is not required. Run `python3 scripts/configure-email.py --config <private-deployment-config> --recipient-file <private-address-file>` to provision sender resources and save the connection string/sender/recipient privately. Set emailTimezone in private configuration to the intended IANA timezone (the setup default is UTC). Deploy the application using the usual script/workflow with that updated private configuration. Update the protected GitHub LIFE_DEPLOYMENT_JSON secret for subsequent releases; do not publish setup outputs.

The connection string is stored in protected Container App secrets. Cosmos and registry access continue to use managed identity. Keep sender credentials out of logs, Git, prompts, and browser code. The recipient is fixed server-side; this is not a general-purpose email relay.

Issue a planning-assistant credential with learning:read, assistant:read, planning:propose, and notifications:send. Set sendDailyEmail=true in its private runtime configuration. scripts/assistant-run.mjs sends after saving the daily note; Sunday planning remains a Codex proposal unless email for that routine is separately authorized.

## Delivery behavior

One persisted delivery record per recipient/date prevents duplicate daily emails even if different command keys are used. A lease coordinates simultaneous callers, and retries reuse the same Azure operation ID and saved poller state. Provider acceptance is recorded separately from actual mailbox delivery. Accepted retries return alreadySent=true. Check inbox/spam when verifying the first message; the API does not claim mailbox delivery without a delivery receipt.

Daily email is triggered when the local assistant runs. An available Mac/Codex runtime is still required; this feature does not replace it with an always-on cloud assistant. Browser push is a separate optional channel requiring user opt-in and is not enabled by this email feature.

Travel events may supply endTimezone for the destination. Email shows each event’s start timezone and optional end timezone explicitly, including the arrival date for overnight trips. Other events default to their existing timezone.
