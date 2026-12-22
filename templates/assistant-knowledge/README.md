# Assistant knowledge template

Copy this template into a private knowledge folder. Set the path in private runtime configuration. Keep populated copies out of Git.

Use these folders as needed:
- preferences/: timezone, availability, planning and reminder policies.
- goals/: purpose and context linked to API goal IDs.
- plans/: dated approved-plan summaries and API IDs.
- decisions/: durable planning decisions.
- integrations/: non-secret runtime notes; keep real deployment identifiers private.

Operational calendar and progress state belongs in the API. Notes are context or timestamped snapshots. The agent must explicitly load relevant files; filesystem persistence alone does not create automatic memory.
