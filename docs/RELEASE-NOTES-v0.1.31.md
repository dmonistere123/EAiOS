# 2EP by Allygnment v0.1.31 — workspace appearance and box-specific artwork

Existing standard installations can install this release from **Settings → Updates** after it is published as a stable GitHub Release. No terminal or ZIP upload is required on the receiving box. The updater backs up persistent data, builds locally with that box's settings, verifies the application and rolls back on failure. Discovery never installs automatically.

This is a normal whole-application release based on the current shared v0.1.30 source. It is not the earlier UI-only static ZIP. When upgrading from published v0.1.26, it also includes the reviewed shared v0.1.27–v0.1.30 changes: compact Planner controls and time tracking, improved Today focus, Staff and assistant presentation, conversation/voice layout improvements, DCR work actions and Social/Newsletter improvements. See RELEASE-NOTES-v0.1.30.md for those shared changes. DCR scanning and provider features require each box's existing configuration and are not activated by this release.

## Artwork

- The serving box's assistant and executive names select the artwork after identity bootstrap. The confirmed **Pepper / Austin** identity receives the strawberry-blonde cyborg portrait and matching full-body sidebar figure.
- Pepper's existing `plato`, `content` and `new-bot-4` profiles each receive a distinct Staff portrait. Profile IDs, names, instructions and behavior are not changed.
- Other identities retain the original assistant portrait and sidebar artwork. No other installation is renamed Pepper or Austin.

## Optional modules and preserved data

Projects now requires an explicit `projects` addon selection for both Core and Full. A Full installation with no Projects selection keeps it off; DCR remains subject to its separate existing configuration. Full users who adopted the implicit Projects default in the unpublished v0.1.27–v0.1.30 builds must explicitly select the addon to retain it. Existing project data is preserved.

The separate Projects block-agreement feature is not included in this release. It remains in its reviewed optional-module branch. No LPCA records or other live client data, credentials, environment files, agent profiles, conversations, private Staff photographs or Moxie customization are distributed.

Existing settings, edition/addon configuration, credentials, profiles, skills and saved data stay on the receiving box. The standard updater continues to block personal/customized builds. Fresh-install release pins advance to v0.1.31; this does not convert an existing installation or enable Projects.
