# Local assistant scheduling

The API-backed assistant runner produces a daily briefing or a reviewable weekly plan and saves a dated Markdown summary to the private knowledge folder. It runs locally using Node.js, installed web-app dependencies, and a scoped API credential.

Private configuration contains url, token, timezone, and knowledgeDir. Optional proposedLearningRhythms entries contain goalId, title, weekdays (Monday=1), localTime, and location. These are proposed planning defaults, not automatic approval policies.

Run `node scripts/assistant-run.mjs <private-config> daily` or `node scripts/assistant-run.mjs <private-config> weekly`. The weekly run creates suggested learning sessions in a proposal; it does not add them to the confirmed calendar until the owner approves the plan. Approval checks the occurrence and learning-unit versions so newer work is preserved.

Configure local Codex scheduled tasks with the user's private timezone, daily briefing time, and weekly planning time. Load relevant knowledge and run the script; deliver the concise briefing in Codex. Avoid putting credentials in prompts. A running/available local runtime is required. Configure a cloud runner and explicit knowledge synchronization before migrating away from the Mac.

The assistant credential needs learning:read, assistant:read, and planning:propose on the intended goals. It does not need planning:approve. Keep initial learning defaults clearly labeled as proposals and review them with the owner. Stop buildout-only continuation schedules once implementation is complete; daily and weekly assistant schedules remain separate.
