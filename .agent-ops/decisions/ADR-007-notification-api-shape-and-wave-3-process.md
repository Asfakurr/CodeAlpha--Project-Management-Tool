# ADR-007: Notification API Shape Canonicalization and Wave 3 Process Deviation

- **Status:** `RECORDED (2026-12-07)` — Human acknowledgement requested in the T-020 release ESCALATION
- **Date:** 2026-12-07
- **Phase:** Phase 3 — Wave 3 close-out (T-020)
- **Human Approval Required:** Yes for any change to the approved API; this ADR only documents what shipped

---

## Context

Two documentation/process discrepancies surfaced during the T-019 QA pass and the T-020 final review:

1. **Notification API shape drift.** The Phase 2 architecture proposal (`PHASE-2-ARCHITECTURE-PROPOSAL.md` §9) describes `PATCH /notifications/:id/read` with `meta.unreadCount`. The shipped and tested API uses:
   - `POST /api/v1/notifications/read` `{ notificationId }` → `{ data: { notification } }`
   - `POST /api/v1/notifications/read/all` → `{ data: { unreadCount } }`
   - `GET /api/v1/notifications/unread-count` → `{ data: { unreadCount } }`
2. **Wave 3 branch deviation.** Wave 3 commits (`b5444b2`, `047bf40`, `902f026`, `fa9e5fc`) were committed directly on `integration` without `agent/*` feature branches or `REVIEW-T-016..T-019` reports, contrary to ADR-006.

## Decision

1. **The implemented notification API is canonical.** It is consistent across `packages/contracts`, the API routes, the web client, and the T-019 integration tests. The Phase 2 proposal text is superseded for these routes. The mark-read response schema is `{ notification }` (T-020 fix), matching the route envelope.
2. **Wave 3 history is preserved, not rewritten.** T-020 performs a retroactive review of the Wave 3 surface (`REVIEW-T-020.md`) and records the deviation here. No force-push or history rewrite.
3. **No code change is made to rename notification routes.** Renaming would churn contracts, client, and tests without user-visible benefit.

## Consequences

- Documentation readers must treat `packages/contracts/src/notifications.ts` and the route implementation as the source of truth for notification endpoints.
- Future waves must use ADR-006 branches and review reports; the Wave 3 shortcut is a one-time recorded exception.
- Any future change to the notification API shape still requires Human approval under `AGENTS.md` §4.

## References

- `.agent-ops/reports/QA-T-019.md` (OBS-T019-02)
- `.agent-ops/reports/REVIEW-T-020.md`
- `.agent-ops/reports/PHASE-2-ARCHITECTURE-PROPOSAL.md` §9
- `.agent-ops/decisions/ADR-006-agent-ownership-and-git-workflow.md`
