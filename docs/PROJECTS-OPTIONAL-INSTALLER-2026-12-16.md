# Optional Projects module installation

Projects 1.1 adds block agreements, editable time entries, complete/monthly time-history downloads, and block-scoped assistant conversations. It also includes the recent time-first project view, project status controls, E-CRM client selection, and reviewed note polishing. Names use the serving box's configured assistant identity.

Projects requires an explicit addon selection for both Core and Full. Bare Bones, Complete and the base installer entry points are unchanged. A base installation does not expose block views/actions or create the block-agreement table. Its original Daily Planner client/project time-entry component remains byte-for-byte unchanged; the richer component is loaded only by Projects. Existing Projects users should explicitly retain/select the addon when adopting this candidate; historical Full releases enabled it implicitly.

The feature source must first be present in an installed compatible application release. Then run:

```sh
bash install/install-projects.sh --root /path/to/persistent-data --code-root /path/to/active-release
```

This separate entry point activates only Projects in modules.local.json, preserving edition, other addon choices, unknown config fields, identity, credentials and data. It saves prior module choices, is idempotent, creates no client seed data, and does not restart services. It is an activation entry point, not an independent code updater: it deliberately refuses a code tree missing the module. It does not call the base installer, download code, or opt in to DCR or scanning. The general application updater still replaces a whole application bundle, so a module activation is not a claim that unrelated application code was selectively updated.

New block schema is lazy/additive. Core-only API calls cannot access block views, block actions, or scoped block conversations. Project association and block ownership are checked server-side. Base client-only time tracking remains supported. A new addon installation starts empty; LPCA and Don's records are not part of the installer.

Pepper is excluded from this activation pending Austin's decision. The separate Pepper UI-only package is based on v0.1.26 and contains no Projects or DCR module code.

## Validation

The final application suite passed: 144 files, 969 tests, one skipped. The Projects API/block conversation/UI subset also passed after the final assistant-name cleanup (eight tests). All 45 installer/updater script tests passed. Production TypeScript/Vite build and lint passed; lint reports 69 warnings and Vite retains its bundle-size warning. The jsdom media-method notices remain non-failing.

The base installer entry points, distribution builder and generic Daily Planner TimeTracking component were checked byte-for-byte against the shared baseline and remain unchanged. No live-client data or private settings were packaged. This commit is not a published application release; Pepper was inspected read-only and no remote activation occurred.

## December 19 standard release update

v0.1.33 ports this optional addon onto v0.1.32, including its Recordings links. Austin has now requested Projects. Settings provides an explicit private-HTTPS activation path for an operator with browser access only. New module selection is backed up and model/identity settings are retained. When enabled, Daily Planner links to Projects for time tracking; Projects → All time entries preserves access to earlier client-only time. Core/non-adopting installations retain the original time form. Earlier Pepper exclusions and terminal-only directions above describe the December 16 candidate, not this requested rollout. See RELEASE-NOTES-v0.1.33.md.
