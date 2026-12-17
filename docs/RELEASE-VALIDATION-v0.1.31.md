# v0.1.31 release candidate validation — December 17, 2026

Candidate branch: `codex/pepper-in-app-release`, based on shared v0.1.30 / `6dd1be149b144447472bc973720e763a125ffa6c`.

| Check | Result |
| --- | --- |
| Application suite | 140 files passed; 965 tests passed, one optional integration test skipped |
| Installer/updater Node suite | 44 passed |
| Installer workflow/profile preservation | One Python test passed |
| Safe sidecar subset | Nine passed; existing independent development venv used, current candidate test source |
| Production TypeScript/Vite build | Passed; existing bundle-size advisory |
| Lint | Passed; 63 warnings |
| Browser identity separation | Passed for Pepper/Austin and Ally/Don using one compiled live-mode UI with a deliberately different build identity |
| Staff mapping | Three actual Pepper profile IDs receive their own image; other identities retain existing behavior |
| Optional module boundary | Existing Full module choices yield the same enabled list as the inspected v0.1.26 Pepper installation; Projects and DCR stay off |
| Old updater compatibility | The unchanged v0.1.26 checker discovers a simulated stable v0.1.31 publication as `available` |
| Whitespace check | Passed |

Browser and updater checks used isolated fixtures. No real provider calls, sends, posts, remote installation, service restart or tailnet change occurred. Non-failing jsdom media-method notices remain. Source code for backend APIs, storage, sidecar and updater is unchanged from v0.1.30, except the explicit Projects selection boundary in `app/server/modules.ts`.

Candidate artifacts and local evidence are prepared under `output/releases/2EP-v0.1.31`. The local candidate tag and archives do not mean a release has been published. A stable GitHub Release must be published before an existing box's Settings → Updates can discover it.
