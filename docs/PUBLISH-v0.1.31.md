# Publication review: v0.1.31

Purpose: let an operator with only browser access update Pepper through Settings → Updates. The installed app accepts published stable releases; it has no custom ZIP-upload endpoint. A pushed tag alone is not discoverable.

Review RELEASE-NOTES-v0.1.31.md and RELEASE-VALIDATION-v0.1.31.md. This is the current shared application with conditional Pepper/Austin artwork and explicit Projects opt-in, not a static UI-only deployment. The public release will be visible to other standard installations; each installation must opt in to installation. There is no remote fleet activation.

After the required executive approval:

1. Verify the reviewed candidate commit and local v0.1.31 tag are unchanged and the worktree is clean. Verify origin/main still points to the reviewed v0.1.30 base; if it moved, stop and reconcile/revalidate before publication.
2. Fast-forward the shared main branch to the reviewed candidate without overwriting any dirty worktree. Push the reviewed main commit and v0.1.31 tag together, atomically, using the normal repository publication policy. Never force-push.
3. Publish v0.1.31 as a non-draft, non-prerelease GitHub Release and mark it latest. Use RELEASE-NOTES-v0.1.31.md as the body. Upload the four prepared distribution/checksum files. The publication destination is the public dmonistere123/EAiOS repository.
4. Verify the public releases/latest API returns v0.1.31 and that Pepper's same-origin Settings → Updates check shows it as available. Do not initiate installation on Pepper or any other box as part of publication; the operator chooses Install update in the app.

The repository's AGENTS.md requires an unassigned approval task before external publication unless explicitly overridden by the user. No push or GitHub publication is performed during candidate preparation.

Publishing capability check: repository SSH access works and the GitHub connector reports push/admin permission. This connector does not expose release creation, no existing local GitHub HTTPS release credential was found, and browser attachment is currently unavailable due to a Codex network-policy requirement. A release-capable authenticated publisher or the repository owner's GitHub browser session is needed for the final Publish release action. Do not create new credentials, expose tokens or weaken access controls as a workaround.
