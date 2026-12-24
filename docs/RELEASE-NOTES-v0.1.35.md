# 2EP v0.1.35 — Reliable voice task status and progress

- Fixes premature task failures when Hermes has accepted a request but has not yet reported that its worker is running. The original request stays pending without being submitted again.
- Adds one spoken progress update after 30 seconds for a pending voice request. Fast answers skip it; ending voice cancels it. Uncertain delivery and waiting-for-input states use appropriate wording.
- Restores the red portrait ring throughout active, unmuted voice mode, including while working or speaking. Muting or ending voice clears the ring.

Uses each box’s existing assistant name and artwork (including Pepper), voice settings, profiles, credentials, approvals and conversations. No agent instructions or skills are installed or replaced. No local ECP-Engage link is included.

Existing standard installations can use Settings → Updates once this stable release is published, or the existing-box update package. Bare Bones and Complete installers are provided for fresh installations. This release does not install itself on Austin’s computer.
