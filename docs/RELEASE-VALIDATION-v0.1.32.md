# v0.1.32 validation

Shared baseline: v0.1.31 / 89cc517. Candidate includes shared Mobile and Recordings; no personal SER9 backend or live data is included.

- Full app: 1,016 passed / 1 skipped, 149 files passed / 1 skipped. jsdom media notices remain.
- AI connection follow-up: 13 passed across three files; no provider calls.
- Installer tests: 47 passed, including recording WAL backup, busy-job protection, configuration preservation and rollback fixtures.
- Installer profile-preservation Python check: one passed.
- Build with TypeScript: passed, rerun after final server change; existing large-chunk warning.
- Lint: exit 0 with warnings, including two effect-state advisories in Recordings. Not warning-free.
- npm audit: zero known vulnerabilities in the verified lockfile.
- Generated WAV/WebM/M4A local Whisper transcription passed; playlist input rejected. Actual provider analysis and physical phone recording remain untested.
- Browser: desktop and phone viewport preview, transcript corrections, history download and mobile shortcut verified. Separate private personal production rollout checked real HTTPS identity, local transcription, ranges/downloads and preserved modules. These are not proof of Pepper installation.

Recordings is included in all editions but private HTTPS executive access must be provisioned per box. The shared updater does not enable optional Projects/DCR or replace existing names, portraits, agents, skills, credentials or saved records. See RELEASE-NOTES-v0.1.32.md for limitations and one-time setup.
