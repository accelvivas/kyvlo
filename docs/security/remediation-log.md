# Remediation log

**2026-11-28 · KY-SEC-01** — Aligned scan review and clipboard rules with the existing Vault protection policy.

- `src/utils/scanSession.ts` now derives a redacted preview and copy eligibility from the validated destination.
- `src/components/scan/SafeLinkModal.tsx` omits query/fragment values and explains that a confirmed open still hands off the full link.
- `src/components/scan/ScanResult.tsx` guards the actual clipboard call as well as the Copy Link control, and uses the Vault policy to describe save protection accurately.
- `tests/scanner.test.cjs` checks synthetic signed and public links, protected destination types and the destination received by a fake confirmed opener.

No schema, records, permissions, dependencies, or native tooling changed. Existing [Phase 1 review mitigations](../security-review.md) were reassessed against the current source. Other findings remain in the [register](findings-register.md).
