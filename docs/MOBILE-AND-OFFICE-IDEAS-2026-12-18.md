# 2EP mobile and executive-office ideas

Recorded December 18, 2026. Historical product discussion and implementation brief. December 19 update: the three-tab mobile UI is deployed on Don’s SER9 box; the meeting recorder is deployed on that personal box and included in the prepared shared v0.1.32 candidate. See [recording implementation and rollout gates](MEETING-RECORDINGS-2026-12-19.md) and [mobile validation](MOBILE-VALIDATION-2026-12-18.md). The original proposals below preserve the discussion history.

## Priority and confirmed direction

1. Address 2EP Mobile first, targeting **both iPhone and Android**.
2. Build the embedded meeting recorder/transcript workspace next (selected December 19).
3. Keep executive-office member access and controlled delegation in the backlog.

Composio remains the integration layer. Customer connection isolation and enforced external-write approvals remain prerequisites for expanding write-enabled pilots.

## First: 2EP Mobile

The executive wants two primary destinations: the existing 1–3–5 Planner and Ally with a prominent microphone control. Preserve 2EP branding and the serving installation's assistant identity/artwork, including Pepper where configured. The phone must use the same installation, records, conversations, agent configuration, task history, approvals and activity as the desktop.

Recommended first approach: a phone-specific 2EP interface using the current typed adapters and backend. Evaluate an installable web app (PWA) first, with a real-device audio spike before committing to that distribution choice. An installable web app can have a home-screen icon and standalone window. It still needs connectivity to the executive's running 2EP box; retain the private HTTPS/Tailscale access model for the pilot. Do not expose the box publicly or copy provider credentials onto the phone.

### Proposed initial experience

- Bottom navigation: **Planner** and the installation's assistant name.
- Planner: selected date, 1 large / 3 medium / 5 small tasks, completion, adding/editing tasks, scheduling and backlog. Use the existing lane limits and history. Confirm any secondary Planner functions to include during design.
- Assistant: existing conversations, large tap-to-start/stop microphone, visible listening/transcribing/responding states, typed fallback and reply playback controls. Preserve drafts if interrupted.
- Use the same record identifiers and conflict handling on both devices. Prevent duplicate task changes or duplicate chat submissions on reconnect. Clearly show unsaved/disconnected state; do not imply an offline change was saved.
- Keep the desktop layout intact. Do not shrink the entire desktop navigation and side panels onto a phone.

### Evidence from v0.1.31 source

- `app/src/pages/DailyPlanner.tsx` already uses the shared Planner adapter and stacked task lanes; `app/src/app/AppShell.tsx` adds desktop navigation and side panels that need a mobile alternative.
- `app/src/hooks/useVoice.ts` uses browser SpeechRecognition/webkitSpeechRecognition and speech synthesis. Browser support and recognition processing vary.
- `app/src/lib/voiceLive.ts` has a microphone/real-time audio transport; `app/src/components/LiveVoice.tsx` persists delegated work requests and answers, but explicitly describes live captions as temporary. **Do not assume the full voice conversation is already durable.** Define and verify which voice turns are saved before promising desktop/phone continuity.
- No manifest or service-worker setup was found in the inspected app entry points. Installation, update caching and sensitive-data storage policy need explicit design.

### First implementation gate

Test actual iPhone Safari/home-screen mode and Android Chrome/installed mode: permissions, denied access, start/stop, playback, keyboard and safe areas, Bluetooth/headset behavior, interrupted audio, network changes, reconnect and return from background. Prove phone-to-desktop continuity and that an update does not serve a stale incompatible client. Keep private API responses and conversations out of generic offline caches.

Version one targets foreground voice use. Do not promise recording with the screen locked, background listening or offline AI. If reliable foreground audio cannot meet acceptance criteria through the web app, use a native 2EP shell and an appropriate native audio bridge. Meeting recording/background capture may independently justify that later step.

Hermes now advertises official iOS and Android apps and has an official mobile connector plugin. These are useful reference points, but are not a drop-in implementation of 2EP's Planner or approval experience. Investigate component licensing, protocol compatibility, branding and authentication before choosing to reuse their shell. Do not fork their full interface solely to change the branding.

## Later: embedded meeting recorder

Requested flow: record a meeting, retain the audio and transcript, optionally attach it to a Project, and discuss the transcript with Ally without requiring Projects. Include import of an existing recording.

Proposed follow-on scope: explicit recording indicator and participant-consent handling; start/pause/stop; recording recovery and durable chunked uploads; transcription job status and retry without duplicate charges/jobs; timestamps; playback linked to transcript; rename and correct transcript text; summaries, decisions and proposed action items; retention/deletion controls. Speakers should be marked uncertain when attribution is not reliable.

Keep the source transcript distinct from an AI summary. Treat meeting content as untrusted source material. Creating tasks, sending summaries or sharing files should follow the applicable review/approval path. Transcription-provider selection and data handling must be visible. Browser audio can pause or change delivery behavior in the background or when locked, so validate long recordings separately from short voice requests.

## Later: executive-office member access

Requested outcome: a human assistant or other office member signs in with their own account and sees work the executive deliberately gives them. Human users are distinct from AI Staff profiles.

Start with a limited delegated-work inbox: assigned tasks, explicitly shared files/meeting records, comments, progress and deliverable submission. The executive accepts or returns the work. Do not grant blanket access to the executive's mailbox, private chats, journals, credentials, agents, or full project collection.

This requires individual authentication, invitations/revocation, tenant membership, roles and item-level permissions enforced by the server. Apply the same permissions to APIs, downloads, search, retrieval, AI context, tools, exports and background jobs. Hiding navigation is insufficient. Preserve actor/owner/assignee audit history and keep external actions inside explicit authority and approval boundaries. Verify that two members and two customer installations cannot read or act on each other's private records.

The mobile client can be built for the current executive first. Keep authorization boundaries explicit so later member access does not require separate copies of the Planner or conversation system. Member access remains a separate design/build decision, not enabled by this brief.

## References reviewed

- Hermes Mobile: https://hermesagent.com/mobile
- Official Hermes mobile connector: https://github.com/NousResearch/hermes-official-plugins/tree/main/hermes-mobile-app-connector
- PWA installation: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing
- Microphone HTTPS/permission requirements: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- Speech recognition support and processing: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
- Recorder delivery/background limitations: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event
