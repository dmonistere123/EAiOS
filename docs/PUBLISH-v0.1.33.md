# Publication review: v0.1.33

Requested scope: Austin wants Projects and the listening ring only. Based on published v0.1.32 / f54d099988234328e617f912f1536d9f00ce895c. The reviewed Projects addon was ported from e8301e7, preserving v0.1.32 Recordings links and current identity/provider code. Voice indicator source is 9aa9a79.

After executive approval, verify the exact reviewed commit and clean tag; require remote main at the reviewed base, then push main/tag atomically without force. Publish a stable/latest release with RELEASE-NOTES-v0.1.33.md and the standard four distribution assets. Verify releases/latest, asset hashes and Pepper update discovery. Do not install or enable a customer module solely as part of publication.

The public release stays optional on each box. Projects is enabled separately by the operator in Settings over the existing authenticated private HTTPS origin. No new network routes, credentials, profile changes, DCR activation or live customer data are included. The public human-assistant portal does not acquire this private configuration route.

The AGENTS.md approval-envelope workflow applies to external publication. An unassigned task must precede execution unless Don explicitly overrides the policy. Prepare artifacts and validation before asking for that final approval.
