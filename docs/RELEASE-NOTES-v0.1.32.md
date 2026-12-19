# 2EP v0.1.32 — Mobile and meeting recordings

Existing standard boxes, including Austin's Pepper installation, receive this release through **Settings → Updates → Check for updates** after publication. Installation remains a deliberate action. Base/Core/Bare Bones and Full/Complete include Recordings in The App Stack. Projects stays an explicit optional addon; this update does not enable Projects or DCR on Pepper.

## Mobile

Installable 2EP web app for iPhone and Android with three primary screens: Talk, Chat and 1–3–5 Planner. Talk opens first, with the assistant's portrait and existing live voice microphone. Chat dedicates its space to text and answers. A prominent **Record a meeting** shortcut opens the mobile recording workspace without adding a fourth primary tab.

Assistant names, portraits and Staff artwork continue to come from each installation. Austin keeps Pepper, her strawberry-blonde portrait and existing Staff avatars. Other boxes keep their own names and artwork. Agent profiles, instructions, credentials, conversations, playbooks and existing module selections are preserved.

## Recordings

- Record in the foreground with pause/resume, or upload existing WebM, Ogg, M4A, MP3, WAV, FLAC or AAC audio.
- Recover saved browser chunks and resume interrupted uploads. Keep the phone unlocked and the recording screen open; this release does not provide background or lock-screen recording.
- Transcribe locally using Whisper. Review timestamped text against the audio, correct it, and download both the original and reviewed transcript.
- Explicitly request meeting briefs and transcript Q&A through the existing app or Hermes OpenRouter connection. The named model receives transcript text and bounded recent questions; audio stays local. Proposed action items are for review and do not automatically create tasks or send messages.
- Download meeting history for emailing yourself, rename/delete recordings, and optionally copy a reviewed transcript into an enabled Project.

Limits: four decoded hours / 256 MiB per recording, 500 recordings, and 2 GiB stored audio. Local analysis has separate bounded queue and storage limits. Physical Android/iPhone recording endurance is still to be validated; short local synthetic WAV/WebM/M4A transcription and browser layout/recovery tests passed.

## One-time private access setup

Recordings appears in every edition. Audio and transcripts remain unavailable until the box has an existing private HTTPS Tailscale front door and a configured executive Tailscale login. HTTP phone addresses cannot use the microphone. This release does not create network routes or enable Funnel/public access.

For a fresh installation, pass both `--recordings-origin https://your-box.your-tailnet.ts.net` and `--recordings-owner-login executive@example.com`. An administrator can also run:

```sh
node scripts/configure-recordings.mjs /absolute/persistent/data/root https://your-box.your-tailnet.ts.net executive@example.com
```

This saves a private `recordings.local.json` and preserves an existing owner configuration. Existing server-only `EAIOS_RECORDINGS_ORIGIN` / `EAIOS_RECORDINGS_OWNER_LOGIN` settings take precedence. The origin must already route privately to the app's loopback listener. Use the executive dashboard origin, not the public human-assistant portal.

Installers prepare the local Whisper base model in the service user's cache and use the release's Python environment. Runtime transcription works offline and does not download models or send audio away. Model preparation also runs before service rendering so an older Settings updater can install this release. Preparation requires internet if the public model is not already cached. Model download failure leaves or restores the previous application.

## Preservation and rollback

The updater backs up recording SQLite data online, including WAL, and private recording access settings. It refuses installation while audio uploads, transcription or analysis are pending. Finish or explicitly remove abandoned uploads before updating. Rollback restores application services without rewinding newly saved user data. Project transcript copies, downloaded files, backups and provider retention remain separate from recording deletion.

Existing customized/personal builds retain their separate release process. No private client records, personal integrations, runtime audio, transcripts, credentials or per-box access settings are included in this shared release.
