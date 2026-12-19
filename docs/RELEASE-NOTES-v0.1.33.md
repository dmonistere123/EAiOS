# 2EP v0.1.33 — Optional Projects and the voice listening ring

This release adds the reviewed Projects addon and the listening indicator. Existing standard boxes install through Settings → Updates. Projects stays off until explicitly enabled on that box; installing the release does not opt other customers in.

## Projects

After installation, open Settings → Projects module → Review Projects setup → Enable Projects on this box through the existing signed-in private HTTPS Tailscale address. Review and confirm on the intended box. A browser reload refreshes navigation. Terminal access is not required. The existing administrator activation script remains available.

Projects includes project workspaces, project-specific conversations and knowledge, manual time entries, editable time, block agreements, complete/monthly block reports, and optional transcript links from Recordings. Project conversations use that box's existing Hermes profile/model settings; the release never changes provider credentials or selects a different chat model. Optional note polishing uses the separate existing application Concierge model configuration; it is not required for time tracking or project conversations.

When Projects is enabled, the time-entry form moves out of Daily Planner. Planner shows Track time in Projects instead. Projects opens on time entries for the selected project; All time entries also shows prior client-only records by month. Existing entries stay in the same Planner database with their original IDs, dates, durations, clients and project associations. They are not copied, deleted, automatically assigned to a project, or charged against a new block. Legacy client-only rows remain available for review; editing/allocation of project entries stays within their existing project.

Boxes without Projects retain their existing Planner time tracker. The optional module requires Daily Planner, which is already present in standard Core and Full installations. New block storage is lazy/additive. Module activation backs up prior module choices and preserves edition, other addons and unknown configuration fields. No customer records or seed projects are distributed.

## Listening ring

Ally/Pepper's portrait glows steady red while live voice is connected, listening and unmuted, on desktop and mobile Talk. It returns to the existing purple appearance while connecting, muted, handling work, speaking or after the session ends. The existing Listening text remains, so color is not the only indication. Audio playback activity no longer resets a pending work request to Listening.

## Preserved configuration

Pepper/Austin keeps its name, artwork, agent profiles, instructions, conversations, credentials and selected model provider. Other boxes keep their own identity. DCR is not enabled. Existing Recordings and mobile features remain available. The standard updater retains its online backups, active-work checks, health checks and application rollback behavior.

This is a whole-application update followed by an optional Projects activation, not an isolated replacement of a customer database or agent installation. It does not introduce office-member accounts or expand the application into a multi-user system. Physical phone voice testing and live model-provider calls were not part of this release's automated/mock validation.
