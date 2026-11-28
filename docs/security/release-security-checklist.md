# Release security gates

**Verdict: SECURITY BLOCKED.** Required device and signed-artifact evidence is missing. A passing source or Metro check does not establish release behavior.

| Gate | Required evidence / owner | Current disposition |
| --- | --- | --- |
| Dependency and build policy | Release engineering records audited lockfile, resolves or risk-accepts the tooling advisory, and checks signing, updates and merged manifests. | OPEN |
| Authentication and capture | Device QA runs [D09/D10](../device-qa.md) on Android/iOS, including canceled auth, no device lock, app-switcher, screenshots, recording, deep link and brightness restore. | NOT TESTED |
| Permissions, platform networking and backup | Release engineering verifies merged app permissions and exported handlers, ATS and cleartext behavior, backup exclusions, protected-key mismatch and reinstall. Use an authorized signed artifact. | NOT TESTED |
| Data lifecycle and privacy | Device QA verifies cancellation/import cleanup, deletion, protected views, clipboard behavior and offline traffic using synthetic records only. | NOT TESTED |
| Documentation and ownership | Product confirms legacy/public image policy, privacy wording, backup behavior and deletion scope. | OPEN |

Stop release on an unauthorized secret disclosure, auth bypass, automatic external launch or unjustified native permission. Keep Expo Go and standalone evidence separate. Device run steps and blocker owners are in [device QA](../device-qa.md).
