# Publication review: v0.1.32

Purpose: ship shared Mobile and Recordings through Settings → Updates and pin fresh Base/Core/Bare Bones and Complete installers. Existing boxes keep edition, optional modules, assistant identity, credentials, agent state and data. Pepper keeps Projects/DCR off unless independently enabled.

Prepare the clean candidate and tag, distribution ZIP, two installer scripts and SHA256SUMS.txt. Review RELEASE-NOTES-v0.1.32.md and RELEASE-VALIDATION-v0.1.32.md.

After the required executive approval:

1. Verify the exact approved commit/tag and clean candidate. Require remote main still at 89cc517147fa558ec52f68fbe6fd65681a08dc54; otherwise stop and reconcile.
2. Push the approved commit to shared main and v0.1.32 tag atomically without force, leaving dirty/unrelated worktrees unchanged.
3. Publish the stable non-draft/non-prerelease release as latest, with the exact release notes and four distribution assets.
4. Verify releases/latest reports v0.1.32 with the expected assets and commit. A pushed tag alone is not discoverable. Each operator separately chooses installation; no remote customer installation is authorized by publication.

AGENTS.md requires an unassigned approval task before external writes unless Don explicitly overrides that policy. No credentials or per-box configuration belong in publication. For browser-only operators, recording access configuration must be completed locally by the administrator or a separately approved on-box assistant action after the update; the installer does not infer an owner from a display name.
