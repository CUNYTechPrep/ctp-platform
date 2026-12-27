# Admins choose the voices of apps on the platform

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Fellows' apps can speak through the classroom router. Which ElevenLabs voices they can use was a setting of the
router, so another voice took a deploy.

## Decision

- Admins set the list on `/admin/tokens/voices`. The router keeps it, and the platform keeps no copy.
- The router gets one more token, `ADMIN_VOICES_TOKEN`, that can only read and set the voices. The platform has it as
  `CLASSROOM_ROUTER_VOICES_TOKEN`.
- Every change sends the whole list and what the page showed before. If they don't match, nothing changes.
- The platform never talks to ElevenLabs. An Admin's browser loads a sample only when they press **Listen**.

## Consequences

- A name that apps use can go away with one click. The window says so first, and the audit log keeps who did it and why.
- A typed id isn't checked, so a wrong one only shows when an app tries to speak.
