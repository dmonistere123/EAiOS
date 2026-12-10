# 2EP by Allygnment 0.1.30

This release refreshes the workspace with a plum and violet theme, a portrait for the assistant and photographic Staff portraits. The assistant is first in the 2EP navigation and Today follows it. Selecting the assistant portrait starts the existing voice mode when available; voice still requires the box's own Hermes configuration and permissions. Agent names continue to come from the serving box.

- Staff orbit portraits are larger, with additional images for Dev, Reach and Local-llama. The Assistant portrait starts live voice, with active controls beside it to preserve chat space.
- Today displays the Planner’s One and its status in a focus card, with a link to recent approvals when decisions are waiting. The sidebar shows superhero Ally when space permits.
- Daily Planner has a compact toolbar, clearer priority and in-progress styling, and quick project creation. Time entries support a date picker, 12-hour time and optional project/client associations. Where Projects is not enabled, time entry and history remain available in Daily Planner.
- Projects provides private projects, scoped conversations, uploaded documents and search, contacts, retained artifacts, archive/restore, and time entries. Complete/Full includes Projects; Bare Bones/Core can enable it as an optional addon. Existing edition and addon choices are preserved.
- DCR offers four dismissal reasons, a Planner backlog action and a project action with source and supported attachment import; individual import failures are reported. DCR remains separately configured per box.
- Social Media can archive posts whose publication status is uncertain without retrying them. The Newsletter workspace supports draft writing, reference images, refinement, 16:9 banners and export; LinkedIn publication is manual.
- Assistant conversations support new sessions and resizing. Project and Assistant uploads support up to 20 MB subject to file type and processing limits.

The updater snapshots Projects databases with SQLite's online backup and checks for active project work. Existing data, identities, credentials, profiles, skills, instructions and module choices are preserved. The standard updater continues to refuse personal/customized builds requiring their own release process. Moxie and any box-specific configuration are not distributed.

Use the separate Bare Bones and Complete installer assets for new installations, and the existing-box update package or Settings → Updates for standard installations. Provider accounts, DCR scanning and voice require the user's own configuration.
