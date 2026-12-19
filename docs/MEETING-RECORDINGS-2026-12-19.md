# Meeting recordings — implementation and rollout, December 19, 2026

Requested by Don after the three-tab Mobile delivery. Shared candidate: `codex/meeting-recorder`, based on v0.1.31 (`89cc517`), prepared for v0.1.32. The current generic mobile changes are included. A separate personal branch preserves the SER9 customizations and was deployed with backups and application-only rollback on December 19. Public release publication follows the repository approval workflow; this document is not a publication receipt.

## Delivered behavior

- Desktop App Stack → Recordings (`/recordings`). Mobile Talk → Record a meeting, or information menu → Meeting recordings (`/mobile/recordings`). The Talk, Chat and 1–3–5 Planner tabs remain the primary mobile navigation.
- Foreground microphone recording with an explicit participant-permission acknowledgment, title, recording indicator, pause/resume, elapsed time, stop/save, microphone cleanup and best-effort screen wake lock. Permission is requested only after Record meeting is pressed. Leaving the foreground stops capture; the UI warns to review audio for gaps. This is not a background or lock-screen recorder.
- Import existing WebM, Ogg, M4A, MP3, WAV, FLAC or AAC audio. Each recording supports up to 256 MiB and four decoded hours. Recording library: 500 items; stored audio budget: 2 GiB across the store. These are initial conservative limits, not device endurance claims.
- Browser IndexedDB journal for captured/imported chunks, serialized uploads, stable recording IDs, ordered chunks, matching-duplicate acknowledgment and count/size completion checks. Successful uploads clear the journal. Incomplete local drafts can resume or download captured chunks; if a browser was killed before saving a chunk, that chunk cannot be recovered. Partial container files may need repair or may fail decoding; originals remain downloadable. Storage failure stops capture and offers an in-memory device download when the page still has the audio.
- Local Whisper transcription, durable queue, explicit retry and queued/running/failed/ready status. Audio never goes to the AI analysis provider. WAV, WebM and M4A were tested using locally generated speech, not user recordings. The synthetic sample misrecognized “Don” as “John”; transcript accuracy is not guaranteed.
- Timestamped transcript, linked audio playback, corrections with optimistic version checks, separate original machine transcript and reviewed transcript downloads. No invented speaker identification.
- A meeting brief with summary, decisions, proposed action items and open questions, plus saved transcript questions/answers. Analysis uses the complete reviewed transcript and up to ten recent completed exchanges from the same transcript version. Versions are labeled; editing a transcript does not rewrite old answers.
- Analysis is **a recording-scoped, text-only Ally experience** using the existing server-side OpenRouter key and an explicitly displayed model. It does not resume a Hermes conversation, use agent tools, create tasks, send messages or share files. This keeps transcripts out of the existing globally browsable Hermes conversation index ahead of full multi-user authorization. To execute a proposed action later, use the normal governed assistant workflow.
- Explicit AI consent before submitting a brief/question. Model default: `google/gemini-2.5-flash`, overridden by server-only `EAIOS_RECORDINGS_TEXT_MODEL`. Transcript, meeting title and bounded recent exchanges go to OpenRouter/the selected model provider only on request; provider retention follows that account's configuration. The request has no tools. Untrusted transcript content is separated from instructions; output is rendered as text.
- Durable AI receipt IDs, one active request per recording, queue capacity/storage budgets, and no automatic replay after uncertain provider completion or process interruption. A browser retry reuses the original receipt. AI prompt snapshots are removed from the job row after completion/failure; transcripts and visible history remain in the private recording store.
- Export meeting history as Markdown, including reviewed transcript, versioned analysis, questions and status. This supports download-and-email without an implicit send.
- Optional Projects attachment copies the reviewed transcript to Project knowledge idempotently. Projects also links back to the owner-protected original audio/meeting workspace. No Project module is required to record, transcribe or analyze. Copies keep their version and survive recording deletion; deleting a recording does not remove project/download/provider copies.
- Rename and confirmed deletion. Recordings remain until the owner deletes them. Deletion removes the active recording, audio chunks, original/reviewed transcripts and local analysis rows; it is not a secure erasure claim for device storage, backups or provider retention.

## Access and persistence

`/api/recordings` requires an exact configured HTTPS Tailscale origin, a loopback connection on both ends, exactly one matching Tailscale Serve login header and same-origin mutations. Cross-site reads are rejected too. The authenticated login determines a hashed server-side owner; callers cannot choose an owner in a request. Metadata, chunks, downloads, edits, AI history, job lookup and deletion all carry that owner scope. Direct unauthenticated loopback reads are refused.

This trusts the local service account and Tailscale Serve as the identity boundary. It does not provide a login system for office members or protect the filesystem from the service account itself. A future multi-user release must implement membership/item authorization throughout Projects and the broader app before permitting staff access. This feature does not make those existing modules multi-user safe.

Private data lives under `<EAIOS_DATA_ROOT>/recordings/recordings.sqlite`, with WAL mode and owner-private directory/file permissions. Existing databases, agents, profiles, credentials and conversations are not migrated or overwritten. Local transcription temporary files use private working directories and are removed after processing; stale working directories from a dead worker PID are cleaned on a later worker tick. Use SQLite's online backup API to capture this store, including WAL, before authorized updates. The shared updater now takes online recording backups, preserves private recording configuration, and refuses updates during incomplete uploads, transcription or AI work.

## Production setup required before installation

Recordings appears in every edition. Its API remains unavailable until private access is explicitly configured. No new commercial addon or Projects dependency is introduced.

Required server-only settings:

- `EAIOS_RECORDINGS_ORIGIN`: exact existing private HTTPS Tailscale origin, with no trailing slash. Do not use the public human-assistant portal/Funnel.
- `EAIOS_RECORDINGS_OWNER_LOGIN`: the existing executive's Tailscale login. It must match the authenticated Serve identity, not a display name.
- Optional `EAIOS_RECORDINGS_PYTHON`: absolute Python executable with `faster-whisper==1.2.1` available. Standard installers use the release sidecar environment; personal deployments may use a dedicated environment.
- Optional `EAIOS_RECORDINGS_MODEL_PATH`: a preinstalled local converted Whisper model directory with `model.bin`, `config.json` and `tokenizer.json`. Otherwise the already cached Whisper base model is used.
- Optional `EAIOS_RECORDINGS_TEXT_MODEL`: OpenRouter analysis model. The UI names the actual model/provider before the user submits a transcript.

`ffmpeg` must be installed. Readiness does not download a model. Both the readiness check and transcription force Hugging Face offline mode; decoding only allows local files/pipes and a bounded audio format allowlist, excluding playlists/network protocols. A missing package/model produces setup status while preserving uploaded audio.

Standard installers prepare the cached base model before service activation, including a bridge for the older Settings updater. Runtime checks and transcription remain offline. Private access can be provisioned using `scripts/configure-recordings.mjs` or explicit installer origin/login flags. See [release notes](RELEASE-NOTES-v0.1.32.md). The helper preserves an existing owner; the release does not create a Tailscale route or public access.

Meeting analysis prefers the app OpenRouter connection and falls back to the same executive's existing Hermes OpenRouter key. Credentials are read on the server and are not copied or returned to the browser. No AI provider request was made for verification.

The personalized SER9 rollout uses its existing private HTTPS route and separate Python environment. Existing Planner, Projects/block agreements, Moxie and human-assistant portal configuration were retained. That private deployment is not distributed to standard boxes. Pepper receives the generic release and still requires its private executive recording access configuration before capture/import is available.

## Verification

See `output/recordings` in this worktree for logs, screenshots and synthetic speech evidence. The sample preview at `http://127.0.0.1:5301/recordings` disables capture, imports and provider calls; sample answers are clearly labeled. The isolated mock profile omits the Planner tab because its authenticated preview backend is not enabled; deployed navigation still retains all three primary tabs.

Physical Android/iPhone microphone permission, interruption/recovery, real keyboard behavior, long-meeting endurance remain real-device validation items. The private production identity path and local transcription were checked separately from the mock preview. No paid AI request or personal audio was used for development verification. Final results are recorded below.

### Final results

- `npm test`: **1,016 passed, 1 skipped**, 149 files passed / 1 skipped. The first full run found one navigation-order assertion requiring the new Recordings route; it was updated and the complete suite rerun. jsdom emitted its existing unimplemented media play/pause notices.
- `npm run build`: passed, including `tsc -b`. Existing large-bundle warning remains (routes bundle about 611 kB).
- `npm run lint`: exit 0 with warnings, including two React effect-state advisories in the new Recordings page and existing advisories elsewhere. Not a warning-free result.
- npm audit: **0 known vulnerabilities** in the verified lockfile.
- Focused acceptance run before the final four added checks: **61 passed**, including the new recording backend/UI/recovery tests plus mobile, navigation and Project regressions. The final full suite includes all additional receipt-retry, module-visibility and Project recording-link tests.
- Local generated-speech pipeline: private durable store → queue → actual Whisper transcription passed. WAV, WebM and M4A formats passed; timestamps are clamped to actual audio duration. No personal audio or model-provider request used.
- A local playlist disguised as audio was rejected by the decoder format allowlist.
- Browser sample preview verified at desktop and 412 × 915 phone dimensions: library, transcript editing, brief, meeting Q&A and actual Markdown history download. No horizontal overflow at phone width. Screen captures: `desktop-library.jpg`, `mobile-brief.jpg`; downloaded sample report: `sample-meeting-history.md`.
- Reviewable recording-only diff relative to the preserved mobile development baseline: `output/recordings/recording-feature.patch`. It is a review artifact, not an installer.

The isolated preview service remains on loopback port 5301 for desktop review. The sample preview does not record a microphone, import audio or contact AI providers. The preview remains isolated from production. Subsequent personal deployment was explicitly authorized and is recorded in its private deployment receipt; Pepper has not been remotely installed.

### Mobile discoverability follow-up, December 19

Don confirmed that onsite meetings make mobile recording essential. Added a prominent **Record a meeting** shortcut immediately below the mobile header on Talk, visible only when Recordings is enabled. It opens the existing `/mobile/recordings` workspace; the three primary navigation tabs remain unchanged. The information-menu shortcut also remains. The sample banner now explicitly explains why the Record button is disabled.

Verified the shortcut and route at 412 × 915, with a screenshot in `output/recordings/mobile-talk-record-shortcut.jpg`. Targeted mobile/voice/capture/UI checks: **24 passed**. Build passed, including TypeScript; lint exit 0 with the previously reported advisories. The final full-suite result above includes the shortcut and installer configuration changes. Physical microphone testing remains pending. Foreground/unlocked capture is the current implementation; lock-screen/background capture is not supported or promised.

### Release and personal production checks

- Shared installer suite: **47 passed**; installer profile-preservation check: **1 passed**.
- Final AI connection follow-up: **13 passed** across three files, including existing Hermes key discovery without copying credentials. Build passed again after this server change.
- Shared lint exit 0 with warnings; dependency audit: 0 known vulnerabilities.
- Personal candidate: **49 passed** across eight recording/mobile files; its production TypeScript/build checks passed. AI connection follow-up: **13 passed**, production TypeScript passed again.
- Personal live check: synthetic 7.24-second WAV uploaded, completed, locally transcribed into two timestamped segments, transcript downloaded and byte-range playback checked; disposable fixture removed. Unauthenticated and cross-origin requests denied. No paid AI call or personal audio used.
- Local transcription and analysis connection readiness are true. Actual provider response and physical phone capture remain untested.
