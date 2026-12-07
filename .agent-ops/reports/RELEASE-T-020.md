# T-020 Release Completion

**Status:** Released  
**Release:** v1.0.0  
**Release commit:** b8a7311977e1d9d85b3ae0520eef782d5105be22  
**Permanent development branch:** integration  
**Release date:** 2026-12-06

## Completion

T-020 was approved and the Wave 3 release gate was completed.

- `integration` was verified before release.
- `integration` was merged into `main`.
- Release tag `v1.0.0` was created and pushed.
- Post-release README cleanup was completed.
- `integration` is retained as the permanent development branch.
- Current `main` and `integration` histories have been reconciled without rewriting history.

## Historical Records

The pre-release review and handoff documents remain unchanged as historical records. They describe the state before release approval and should not be interpreted as the current release state.

## Deferred Non-Blocking Items

The deferred items documented during T-020 remain intentionally unchanged:

- Column realtime events are not emitted.
- Notification route differences are documented in ADR-007.
- The domain event bus remains unused by the current realtime facade path.
- Playwright still requires manually started API and web servers.

These are not release blockers for v1.0.0.
