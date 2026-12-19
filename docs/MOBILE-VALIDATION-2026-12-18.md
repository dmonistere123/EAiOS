# 2EP Mobile — first implementation

December 18, 2026. Branch `codex/mobile-planning`, based on reviewed release v0.1.31. Local development only; no live application, installer, Hermes configuration, credentials or customer records were changed. The application version remains 0.1.31 pending a separately reviewed release.

## Delivered

- `/mobile/planner` and `/mobile/assistant`, with a shared branded header and two-tab navigation. The desktop header links to Mobile view. Phone-sized desktop entry routes redirect to mobile; an explicit full-workspace choice remains available.
- The existing Planner component, typed adapter, server records, revisions and request IDs. Phone capture is collapsible, secondary tools stay out of the main task list, and the view picker is compact. Reopening/resuming the phone refreshes the plan from the same backend.
- The same production assistant request client, saved conversation/profile identifiers and recovery/approval behavior used on desktop. Saved conversations remain selectable. In-memory active selection and unsent drafts survive Planner/assistant tab changes while the app remains open.
- A centered assistant portrait with the assistant name above and a live microphone immediately below. The December 18 follow-up replaces the first dictation interaction with the existing desktop `LiveVoice` session: tap once, speak naturally, hear replies and continue across turns. End and mute controls remain available. Leaving the app, losing the network or changing conversations ends capture; reconnecting never restarts it automatically. Typed messages remain available outside the live session.
- Serving-box assistant name and artwork, including the existing Pepper/Austin selection. No new identity or agent installation.
- Visual-viewport and safe-area handling, 44px minimum control targets, keyboard-sized layout, offline notices, and disabled offline sends. Reconnecting does not automatically resubmit a draft.
- Home-screen manifest, 192/512px app icons, and an Apple touch icon. No service worker, generic response cache, offline editing, public front door or new phone credential store was added.

## Data and voice boundaries

The phone connects to the executive's existing HTTPS installation through its current private access arrangement; that box must remain running/reachable. This is an installable web app, not an App Store/Play Store package.

Production uses the existing backend and its normal connection checks. The UI preview uses isolated synthetic Planner records and in-memory sample assistant responses, explicitly marked Preview. It never calls an AI provider or modifies the real Planner.

Mobile now uses the same WebRTC-based `VoiceLiveSession`, existing server voice bridge, configured voice service and durable work-request delegation as desktop. Provider keys remain server-side. Delegated requests and answers are saved in the chat; live social turns/captions retain the existing desktop behavior and are not promised as permanent transcripts. Audio is not retained as a meeting recording. Device permissions, playback and audio routing still require physical-phone verification. Manual read-aloud remains available for saved responses.

Existing assistant recovery receipts continue to use bounded browser local storage. Mobile draft buffers and the active mobile selection are memory-only and do not survive a reload. This is not a claim that the app stores no private information on a device.

## Verification

- Full application suite: **974 passed, 1 skipped** (141 test files passed, 1 skipped). Focused mobile/assistant/artwork acceptance: **47 passed**. Production type check/build passed with the existing bundle-size warning. Lint passed with 63 existing warnings; no new mobile lint warnings. `git diff --check` passed. Local logs and `validation.json` are in workspace `output/mobile-v1/`. Non-failing jsdom media-method notices remain.
- Mobile acceptance covers module gating/failure, phone routing/full-workspace choice, conversation/profile continuity, draft retention, offline/reconnect behavior, dictation finalization with one submission, failure preservation, stopping capture on backgrounding, and speaking a completed voice reply once without cutting it off during conversation binding.
- Browser UI exercised at 390×844, 412×915 and 390×500. No horizontal document overflow in these assistant layouts; microphone/Send controls remain above bottom navigation in the short viewport.
- In the isolated preview, created and completed a priority in mobile Planner, then opened desktop Today and observed the same completed One. Typed a sample assistant request, retained a follow-up draft through a Planner round-trip, and reopened its conversation. Verified desktop and mobile navigation both remain accessible.
- Manifest and PNG assets are present in the production build. Existing production MIME handling already supports `.webmanifest`.
- Browser screenshots are under workspace `output/mobile-v1/` (not release assets or application records).

## Before production or wider POCs

1. Test actual iPhone Safari + home-screen installation and Android Chrome + installed mode over private HTTPS. Verify permissions, denied permission, voice recognition, spoken reply autoplay/manual fallback, Bluetooth/headset routing, keyboard, lock/background interruption and reconnection. A desktop viewport is not physical-device coverage.
2. Exercise the existing live gateway/request lifecycle from a controlled test installation. No real microphone recording, provider calls, customer installation or live deployment was performed in this development task.
3. Resolve/review the existing dependency audit advisories before release. The unchanged lockfile reports seven vulnerabilities (three moderate, three high, one critical), including Vite development-server advisories and React Router/transitive advisories. The development preview binds only to loopback; do not expose Vite as a phone/production endpoint. Dependencies were not upgraded as part of this feature.
4. Review the changes and follow the existing approval/release workflow for deployment. Do not ship this by replacing files in a live `dist` directory or by overwriting box identity/configuration.

Meeting recording and executive-office member logins remain separate backlog items in [the scope brief](MOBILE-AND-OFFICE-IDEAS-2026-12-18.md).

## December 18 live voice follow-up

Don requested the same back-and-forth voice as the desktop Ally microphone, with a centered portrait, title above and microphone below. The shared mobile code and personal SER9 candidate both include that revision. Focused live voice, mobile, transport/server and desktop dictation checks: 61 passed in eight files. Shared mobile/live-voice checks: 16 passed, and the shared TypeScript build passed. No live provider session was opened by these tests. Physical Android/iPhone audio tests remain pending. See the personal installation report for the actual rollout receipt; this does not publish a shared installer.

## December 19 three-screen follow-up

Mobile now opens Talk, with separate Chat and Planner tabs. Talk has an enlarged portrait and no text composer; Chat dedicates its space to text and answers, with compact keyboard-height controls. The manifest retains its identity and scope, changes the start URL to Talk, and supports one-time legacy standalone launches from Planner without redirecting later Planner tab selections. Shared routing/voice/artwork checks: 15 passed; shared TypeScript build passed. Personal rollout and the exact full-suite limitations are recorded in `MOBILE-THREE-TABS-2026-12-19.md` in the isolated SER9 worktree. No shared installer was published.

## Shared v0.1.32 preparation, December 19

The dependency lockfile was upgraded and audit now reports zero known vulnerabilities. Mobile and Recordings are included in the shared v0.1.32 candidate: 1,016 tests passed, one skipped; 47 installer tests and one profile-preservation check passed. Build and lint passed with documented advisories. Shared publication still follows the approval gate. See MEETING-RECORDINGS-2026-12-19.md for the actual personal production checks and remaining phone/provider limitations.
