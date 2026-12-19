# 2EP by Allygnment Installer

One-command setup for a fresh CEO box.

## Prerequisites

- Linux (Ubuntu 24.04 / Debian 12 tested). macOS may work with minor path tweaks.
- `git`, `curl`, `sudo` (`ffmpeg`/`ffprobe` are installed automatically on Ubuntu/Debian)
- Internet access to pull Node.js, Hermes, and the EAiOS repo

## Quick start

```bash
# Fresh box with nothing installed:
curl -fsSL https://raw.githubusercontent.com/dmonistere123/EAiOS/main/install/install.sh | bash -s -- \
  --repo-url git@github.com:dmonistere123/EAiOS.git

# Or from a USB/local copy of the repo:
./install/install.sh

# Non-interactive (use defaults):
./install/install.sh --non-interactive --agent-name "Ally"
```

The installer:

1. Checks OS and basic tools.
2. Ensures Node.js >= 24 is installed.
3. Ensures Hermes Agent is installed.
4. Clones or uses the EAiOS repo.
5. Installs app dependencies with `npm ci`.
6. Sets up the sidecar Python venv (`sidecar/.venv`) with knowledge + podcast dependencies from `sidecar/requirements.txt`.
7. Generates a dev token and creates `app/.env.local` from the template.
8. Creates `sidecar/.env` from `sidecar/.env.example` for optional Podcast TTS/provider keys.
9. Builds the app after the box’s identity and live settings exist, then renders and installs systemd user units.
10. Starts services and runs verification probes.

## Agent name

During install you will be prompted:

```
Orchestrator name [Ally]:
```

Your choice becomes the assistant display name throughout 2EP, including Executive Insights, Today, Travel, voice, chat and new itinerary labels. The installer saves it as `VITE_AGENT_NAME` in the private `app/.env.local`. Core and Full use the same identity configuration; rerunning the installer preserves an existing file byte for byte. Names with spaces, apostrophes and accents are supported.

The installer uses the existing default Hermes profile as the orchestrator. It does not create specialist profiles. New agents are created only later through an explicit Staff → Add agent action.

Per-box identity and delivery values live in the gitignored `app/.env.local`, never in application source:

```dotenv
VITE_AGENT_NAME="Pepper"
VITE_EXECUTIVE_NAME="Austin"
VITE_TELEGRAM_HOME_DELIVERY=telegram:-1001234567890
```

At startup, the browser reads `/api/identity` from its own server before loading pages and adapters. The server reads the active release’s private env file (including the updater’s preserved symlink), then the persistent data root if needed, then environment-only configuration. Only assistant/executive display names are returned, never credentials. Changing the saved display name takes effect after a page reload; no frontend rebuild is needed. If identity cannot be loaded, the UI uses “AI Assistant,” not another machine’s bundled name.

This changes display names and newly generated app messages. It does not rewrite saved conversations/reports, change internal profile IDs, or edit the assistant’s SOUL/persona instructions.

The Telegram destination is optional. If it is absent, scheduled Telegram delivery stays disabled rather than falling back to another box's recipient.

To skip the prompt in automation:

```bash
./install/install.sh --non-interactive --agent-name "Jarvis"
```

## After install

1. **Edit `.env.local`** with real credentials:
   ```bash
   nano ~/eaios/app/.env.local
   ```
2. **Edit `sidecar/.env`** with optional podcast/TTS provider keys:
   ```bash
   nano ~/eaios/sidecar/.env
   systemctl --user restart eaios-knowledge-sidecar
   ```
   Keys: `ELEVENLABS_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_CLOUD_PROJECT` + `GOOGLE_APPLICATION_CREDENTIALS`. Edge TTS works without a key.
3. **Enable boot persistence** (optional, recommended for a headless appliance):
   ```bash
   sudo loginctl enable-linger $USER
   ```
3. **Check services**:
   ```bash
   systemctl --user status 'eaios-*'
   ```
4. **Open the app**:
   ```bash
   xdg-open http://127.0.0.1:5200
   ```

## Options

| Flag | Description |
|------|-------------|
| `--repo-url <url>` | Git URL to clone (required when curl-piped). |
| `--branch <name>` | Branch to checkout (default: master). |
| `--root <path>` | Install location (default: `~/eaios`). |
| `--agent-name <name>` | Display name for the orchestration agent. |
| `--executive-name <name>` | Executive display name (default: Executive). |
| `--telegram-home-chat-id <id>` | Optional numeric Telegram chat id for scheduled delivery. |
| `--non-interactive` | Never prompt; use defaults or flags. |
| `--skip-node` | Skip Node installation check. |
| `--skip-hermes` | Skip Hermes installation check. |
| `--run-tests` | Run `npm test` after build. |

## Environment template

`app/.env.local.example` is the canonical template for a fresh install, and `sidecar/.env.example` is the canonical template for sidecar provider keys. Keep both up to date when you add required environment variables.

## Distributing EAiOS

For distribution to a fresh box:

1. Push updates to the GitHub repo.
2. On the fresh box, run:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/dmonistere123/EAiOS/main/install/install.sh | bash -s -- \
     --repo-url git@github.com:dmonistere123/EAiOS.git
   ```

Or ship a tarball/USB containing the repo and run `./install/install.sh` from it.

## Updating a shipped box

Already-installed CEO boxes can be updated deliberately (not automatically) via:

```bash
cd ~/eaios
./scripts/eaios-update.sh
```

The update wrapper:
1. Records the current version/git SHA.
2. Pulls the latest code from the configured branch.
3. Rebuilds the app (regenerates `version.json`).
4. Refreshes the sidecar Python venv.
5. Backs up the shared state database with SQLite before any pending migrations, then runs new migrations in `migrations/`.
6. Re-renders systemd units if templates changed.
7. Restarts the eaios-* services.
8. Verifies the install (ports, endpoints, config files).
9. Records the outcome in the `eaios_update_log` table in `~/.hermes/state.db`.

**Why not automatic (OTA)?** EAiOS follows the approval-gate culture — state-changing actions are deliberate, never silent background updates. The Settings page shows the current build version and update history so you know what each box is running. If OTA is needed later, the update script exists and a systemd timer can wrap it, but the design doc (docs/design-update-path-2026-09-14.md) recommends staying with deliberate updates.

You can check the running version from within the EAiOS Settings page or via the API:
```bash
curl http://127.0.0.1:5200/api/version
```


### Update and rollback safeguards (2026-09-16)

- Commit or stash all tracked and untracked work before updating. The updater refuses a dirty repository and uses a process lock to prevent concurrent attempts.
- `git`, Node >=24, `npm`, `uv`, and `flock` must be available. The updater does not download tools through an unchecked installer pipeline.
- Every invocation rebuilds, restarts, and verifies, including an unchanged commit. This allows retrying an interrupted or failed deployment.
- Default updates preserve the shipped branch-update behavior. On a detached checkout, `EAIOS_BRANCH` or the remote default branch is used (falling back to `main`). Use `--to <published-tag>` to deploy a specific release. This is not a latest-tag or major-version selector.
- Rollback uses local Git objects, works offline, and returns to the pre-update revision of the latest code-changing update attempt. No-op updates and previous rollback operations cannot overwrite that rollback point.
- Logging and migration tools are copied outside the checkout for the duration of an attempt, so rolling back to an older release without those tools still finishes the audit log.
- Failures and interrupts record the failing stage and a completion timestamp. A failure does not automatically restore the checkout, services, or shared databases; inspect the history, then retry or run `./scripts/eaios-update.sh --rollback` deliberately.
- SQL migrations and their ledger entries are transactional. Pre-migration backups are retained in `~/.hermes/eaios-migration-backups/` (or beside an overridden `EAIOS_STATE_DB`). Code rollback retains the current shared database to avoid losing newer runtime records; migrations must remain compatible with older releases.
- Production version reporting is captured from the configured distribution directory at process startup. A rebuild does not change the version an existing process reports. Missing manifests and failed live requests show as unavailable. Only clean commits with a matching stable SemVer tag are labeled stable.
- Release creation rejects untracked work, runs application tests and a build, and updates both package metadata and the lockfile before tagging/pushing. Existing failing application tests must be fixed before a release can pass that gate.

## Weekly releases and safe updates

Settings includes **Check for updates** and a separate confirmed **Install update** action. The weekly background check only discovers published stable GitHub Releases. It never installs automatically. A pushed version tag must also be published as a GitHub Release to become discoverable.

First-box release preparation: commit the complete application, run the release helper for the chosen version (the existing 0.1.0 is supported for the first release), and publish the matching GitHub Release with notes. Confirm Settings can check GitHub successfully before shipping. Public repositories need no release-check token. Private repositories need a server-side read-only token in `EAIOS_GITHUB_TOKEN` or `$HERMES_HOME/eaios/github-token`; use mode 600 for the token file.

```bash
systemctl --user is-enabled eaios-update-check.timer
systemctl --user is-active eaios-update-check.timer
systemctl --user list-timers eaios-update-check.timer
journalctl --user -u eaios-update-check.service --no-pager -n 30
```

The timer checks weekly, remembers missed checks across reboots, and staggers boxes by up to twelve hours. Enable user lingering so checks and application services work without an interactive login.

Release installs stage independent code and dependencies under `~/.local/share/eaios/releases`. `EAIOS_DATA_ROOT` and `EAIOS_REPO_ROOT` keep pointing at the original installation; `HERMES_HOME` and any explicit absolute `EAIOS_KNOWLEDGE_DATA_DIR` retain their existing values. Box-specific files and shared databases remain in place. Online backups and installation status are private under `$HERMES_HOME/eaios`. Migrations must be additive and compatible with the previous release. Installation waits for an idle box and checks both dashboard build identities after activation.

After a failed installation, read Settings and the `eaios-release-install` journal. Preparation failures leave the running application untouched; activation failures attempt to restore and verify the previous services. An interrupted or unrecovered installation requires administrator inspection of deployment metadata and service paths before retry. Never restore shared database backups while writers are running or without reviewing work created since the backup. Retain releases and backups manually until a retention policy is implemented.

Once a box runs a staged release, use Settings for application updates. Rerunning bootstrap or the original checkout service installer can overwrite the active release paths. The older branch updater remains available for administrator support and is not the Settings installation mechanism.

### Navigation Concierge

The bottom-right brain widget uses the application's text-only provider endpoint and packaged `concierge/SOUL.md`. Fresh installs and full Settings releases include both; no Hermes profile setup, migration, or new credentials file is needed.

By default it reads `model.provider` and `model.default` from the service's `$HERMES_HOME/config.yaml`. Supported providers are `openrouter` and `openai`, using fixed official API endpoints. It reuses the matching `OPENROUTER_API_KEY` or `OPENAI_API_KEY` already in the server environment or private `$HERMES_HOME/.env`. It does not use Hermes OAuth, pooled credentials, gateway overrides, or fallback models. Unsupported configurations fail visibly rather than switching models.

If authentication is missing, an administrator must securely provision the matching key in that existing private server-side `.env` file, or the service environment, through the normal approved secrets process. Never paste keys into the widget, browser configuration, source files, or chat. If a box needs a different supported model/provider, set both `EAIOS_CONCIERGE_PROVIDER` and `EAIOS_CONCIERGE_MODEL` in its server environment. A service-environment change requires the normal reviewed restart; file configuration is read on each request.

Check `/api/concierge/context` and open the widget after the normal approved deployment. Neither action calls a model. A separately authorized test question is needed to verify provider authentication/model compatibility. See [Concierge operation and rollback](CONCIERGE.md) for limits and release checks.

## Scheduled work defaults (v0.1.12)

A genuinely new Hermes home receives the scheduled-work policy before services start:
configured internal work needs no repeat approval; scheduled Telegram output to the
executive is allowed; other communications still require approval.

An existing Hermes home is preserved by default, even when installing EAiOS there
for the first time. Explicitly adopt the new policy with:

```sh
./install/install.sh --apply-scheduled-work-policy
# Or, on an existing installation:
bash scripts/eaios-update.sh --to v0.1.12 --apply-scheduled-work-policy
```

The updater flag is optional and cannot accompany rollback. Settings-based upgrades
leave policy untouched; afterward use the helper described in the v0.1.12 release
notes if you want to opt in. Custom instruction text is preserved and backed up.
No existing cron prompts, delivery targets, credentials or account bindings are
changed by this installation option.

## v0.1.23 edition contents

Both editions use **2EP by Allygnment**, with **Enhanced Executive Performance**
and **An Executive AI Operating System** beside the logo in a compact header.
The browser title, icon, help labels and installer messages use the new identity.
Existing installations keep their paths, services, credentials and saved settings.


Both editions include the expandable 2EP, The App Stack, and Settings navigation,
and the orbital Staff page with the AI assistant first and the human assistant
beneath it as a delegation backstop. The HI Assistant entry opens existing contact
and delegation tools, with open delegation details beneath the summary card; it
does not create a separate human login.

Full includes the ticker dashboard, footer, and watchlist settings. Stock movers
and selected Bitcoin widgets open expanded. Core excludes all ticker surfaces
and its data endpoint. Both editions include the approval executor-routing repair.
Existing module selection files are preserved during updates; installing a new
release does not convert Core to Full or change saved ticker preferences.

Today shows only unfinished approvals, delegations, and schedule runs with recorded
activity in the last 24 hours. Completed and archived items are excluded, and
older records remain in their source modules. Saved tasks remain accessible separately.
Delegatable uses saved Executive Insights, and Outlook calendars remain unchanged.
See [Today data sources](TODAY-DATA-SOURCES.md) for per-box calendar selection.

For a fresh Core installation pinned to this release:

```sh
curl -fsSL https://raw.githubusercontent.com/dmonistere123/EAiOS/v0.1.23/install/install-core.sh | bash
```

For a fresh Full installation pinned to this release:

```sh
curl -fsSL https://raw.githubusercontent.com/dmonistere123/EAiOS/v0.1.23/install/install.sh | bash -s -- --repo-url https://github.com/dmonistere123/EAiOS.git --branch v0.1.23
```

Existing installations should use Settings → App Settings → Check for updates → Install update
after the matching GitHub Release is published.


## Human booking workflow (v0.1.21)

Travel retains Duffel flight search but production no longer purchases reservations.
Selected flights, hotel, car and dining plans become a required itinerary attachment
on a reviewed human delegation email. The assistant records checklist progress and
confirmations; only executive completion approval removes the delegation from the
open queue. Existing trips and delegation history are preserved.

For remote checklist access, configure `EAIOS_ASSISTANT_ORIGIN` on both dashboard
services to a dedicated HTTPS origin, e.g. `https://your-box.example:8443`.
The front-door process (port 5173) then starts an assignment-only listener on
loopback port 5280 (`EAIOS_ASSISTANT_PORT` can override this). Route that HTTPS
origin exclusively to the listener. It must never proxy executive APIs. Each link
has a seven-day expiry and can be rotated/revoked in HI Assistant. Links contain
private bearer credentials; do not forward them or publish them. No network
exposure is enabled automatically by installers. Without this setup, executive
HI checklist controls work, but a remote assistant link is unavailable.

Hotel/dining web research uses the configured app OpenRouter key. Suggestions
include source links and make no availability or price promises. Duffel test/live
search mode continues to follow the existing key; neither mode books through EAiOS.

## Conversational trip planning (v0.1.21)

Travel uses Tell Ally → Your Options → Finalize & send. Stay destination and
arrival airport are independent. Refine options in the trip conversation, or
use Plan a similar trip to copy preferences into a new trip with new dates.
Hotel and restaurant research returns up to ten sourced options per category;
airline preferences can be preferred or required. See the [release notes](RELEASE-NOTES-v0.1.21.md).

## v0.1.23 podcast promos and assistant identity

This release includes the compact 2EP header, expandable navigation, orbital Staff,
per-box assistant naming, and 90-second podcast promo videos with prompt-based revisions.
DCR is not included in either edition: no DCR page, navigation entry, API, or scanner.
Existing private DCR data is not deleted by updates. The executive's personal DCR pilot
should stay on its personal release until explicitly migrated.

See [v0.1.23 release notes](RELEASE-NOTES-v0.1.23.md) and [Podcast promo setup](PODCAST-PROMOS.md).

## v0.1.24 ERM distribution

Full includes ERM under The App Stack. Existing Full boxes (including legacy boxes
without `modules.local.json`) gain ERM after installing this update. Core continues
to exclude ERM unless it is explicitly selected as an addon. The updater preserves
the module file and per-box assistant identity; it does not convert editions.
The release includes ERM's API, UI, notes database support and online update backup.
DCR remains outside the general distribution.

Core installer:

```sh
curl -fsSL https://raw.githubusercontent.com/dmonistere123/EAiOS/v0.1.24/install/install-core.sh | bash
```

Full installer:

```sh
curl -fsSL https://raw.githubusercontent.com/dmonistere123/EAiOS/v0.1.24/install/install.sh | bash -s -- --repo-url https://github.com/dmonistere123/EAiOS.git --branch v0.1.24
```

Existing machines use Settings → App Settings → Check for updates → Install update.
See [ERM operation and provider setup](ERM-IMPLEMENTATION.md).

The planned Bare Bones and Complete installers will build on Core and Full.
"Complete" means all generally released modules; private pilots such as DCR stay
separate until approved for general distribution. Reducing the current Core
contents further is a future packaging decision, not part of this update.

## v0.1.25 E-CRM name

ERM is now displayed as **E-CRM — Enhanced CRM**. This is a cosmetic rename;
existing `/erm` links, the `erm` module setting and contact/note storage remain compatible.
Full includes E-CRM and Core keeps it optional. DCR remains a private pilot.
Use the v0.1.24 installer commands above with `v0.1.25` in each URL and branch
argument, or install v0.1.25 through Settings → App Settings on existing machines.

## v0.1.30 installer and updater

Bare Bones/Core includes Daily Planner; Complete/Full includes Projects. Projects may be enabled on Core as the `projects` addon in the existing module configuration. Updates preserve each installation's edition and configured addons. When Projects is disabled, private time entries remain accessible in Daily Planner. The updater checks for active project requests and backs up project databases before activation. Voice, DCR and external accounts still require per-box configuration. Personalized builds retain their custom release process and are not replaced by the standard updater.

## v0.1.32 Mobile and Recordings

Base/Core/Bare Bones and Full/Complete include Recordings in The App Stack and the mobile Talk/Chat/Planner interface. Pepper/Austin keeps its own identity and artwork. Projects remains off unless explicitly selected; no edition or agent configuration is changed by this update.

Fresh installs may add `--recordings-origin PRIVATE_HTTPS_TAILSCALE_ORIGIN --recordings-owner-login EXECUTIVE_TAILSCALE_LOGIN`. These options configure an already existing private HTTPS front door; they do not create network routes. Existing installations can use the private `scripts/configure-recordings.mjs` helper described in [v0.1.32 release notes](RELEASE-NOTES-v0.1.32.md). Without setup, the Recordings page explains the requirement and protects all audio endpoints.

The release prepares a cached Whisper base model and selects its sidecar Python environment for local transcription. Runtime audio is not sent to a transcription service. Briefs/Q&A use the existing OpenRouter connection only after explicit user consent. Keep the phone unlocked and recording screen open. Online update backups now include recording audio, transcripts, replies and access settings; active upload/transcription/analysis blocks an update.
