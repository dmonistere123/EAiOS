# v0.1.35 validation

Shared baseline: v0.1.34 / 7ea211bd428bac1b30d91cbd5857d8411571203b. Only assistant request startup tracking, voice progress feedback and the active ring change; no personalized integrations or ECP shortcut.

- Full application suite: 1,037 passed and one skipped; 158 files passed and one skipped. Media-element play/pause stubs report expected jsdom warnings.
- Targeted request and voice tests: 34 passed, including new idle-startup/recovery and 30-second timing/stop/completion-boundary cases.
- Installer/updater suite: 48 passed. Profile-preservation Python test: one passed.
- TypeScript and production build pass. Lint completes with existing React warnings; large-bundle warning remains.
- Personalized local voice tests: 17 passed. Frontend staged separately, original indexes backed up, hashed assets retained, ECP shortcut preserved. Shared package preserves runtime assistant identity and artwork.
- Red active ring visually verified in an isolated preview using the actual application stylesheet. No microphone or audio-provider session used; speech behavior tested through mocked callbacks.
- Idle submissions without a confirmed start, saved answer or explicit outcome remain uncertain rather than being falsely failed or replayed. Historical interrupted receipts are not resubmitted.

Publication is a separate approval step. Austin's box has not been modified.
