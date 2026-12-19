# Voice listening indicator — December 19, 2026

Requested by Don after Austin suggested a visible listening indicator. Isolated branch `codex/voice-listening-ring`, based on shared v0.1.32 / f54d099. This is an unpublished candidate; production services and customer configuration are unchanged.

The assistant portrait ring glows steady red while live voice is connected, listening and unmuted. It returns to the existing purple appearance during connection, assistant speech, pending work, mute and after the session ends. Desktop microphone badge follows the same red state. Existing text status remains available, so color is not the only indicator. No flashing animation. The selectors apply to both Ally and Pepper and to the desktop portrait / mobile Talk header; Staff and other portraits are unaffected.

Assistant audio activity is now tracked separately from pending work. A pause in commentary cannot incorrectly reset Working to Listening. Once a request finishes or voice reports an interrupted/failed handoff, it can listen again; assistant playback still suppresses the red ring. No transport, provider, model, credential or approval-path changes.

Validation logs and screenshots live in `output/voice-listening-ring`. Focused voice/mobile/artwork checks: 16 passed in three files. TypeScript/build and lint passed; existing bundle-size and lint advisories remain. Browser fixture used actual UI and portaled live voice controls, with simulated connection/audio callbacks. Pepper desktop and Ally mobile at 412×915 both show red while listening; desktop mute and speaking returned to purple. No microphone permission, captured audio or provider call used. Physical phone/live-provider validation remains separate.

The local-only preview fixture and transport stub are excluded from Git and installers. It uses the isolated mock backend profile, never production routes. Final full suite: 1019 passed / 1 skipped. An earlier run was interrupted after a focused error-path assertion was added while that run still held the previous module version; the final run used the unchanged candidate and passed. Existing jsdom media-method notices remain.
