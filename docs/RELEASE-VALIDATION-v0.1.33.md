# v0.1.33 validation

Requested scope: Projects and the listening ring only. Standard shared baseline: v0.1.32 / f54d099. Optional Projects ported from reviewed e8301e7, retaining the current Recordings/project links. No personal SER9 backend or runtime records included.

- Full application suite: 1,031 passed / one skipped; 158 files passed / one skipped.
- Installer/updater suite: 48 passed. Installer profile-preservation Python check: one passed.
- Build and TypeScript passed. Lint exit 0 with warnings (including React effect/dependency advisories); existing large-bundle warning remains. Dependency audit: zero known vulnerabilities.
- New activation/history tests: five passed in three files. They cover private authenticated same-origin activation, required confirmation, stale-settings rejection, idempotence, preservation of a legacy client-only time entry and configuration, global history with no projects, review/cancel/error UI and unavailable private access.
- Projects/block/report/API/Recordings subset: 15 passed across eight files before the final combined run; all included in the full result.
- Listening ring was visually checked for Pepper desktop and Ally mobile with simulated voice callbacks; lifecycle/mute/pending-work checks are in the full suite. No real microphone or model-provider call used.
- Synthetic Projects browser preview: All time entries shows earlier 30-minute client-only time plus a one-hour project entry without reassignment; block view shows one used of 20 purchased hours, 19 remaining, complete/monthly download controls and Pepper-specific summary/chat controls. Fixture API/data is isolated and not packaged. Mock navigation is not a remote module-activation receipt.
- Austin inspected read-only: standard v0.1.32, Full edition, Projects and DCR disabled, Pepper/Austin identity. Available Planner history returned December 2026 with zero time entries. History endpoints cap dates per view at 366; no claim of a filesystem-wide audit.

Publication, customer installation and Projects activation are separate steps. The candidate does not restart customer services or change model/provider settings. Its optional note-polish feature uses the existing Concierge configuration, while project conversations follow the existing Hermes profile. Live provider validation and physical-phone capture are not claimed.
