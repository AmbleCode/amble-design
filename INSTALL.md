# Install Amble Design

Amble Design is an ordinary Amble plugin. It installs from this repository, pinned to a commit
that contains its built files:

```bash
amble plugin install github:AmbleCode/amble-design --ref <commit>
```

`<commit>` must come from the [`installable` branch](https://github.com/AmbleCode/amble-design/commits/installable).
`main` holds source only and does not install as it stands.

The computer running the Amble host needs Git. Nothing is built there: no Node.js, npm or other
download is needed.

Plugins are trusted, unsandboxed code: server code runs with the host user's access. Review the
source, make sure plugin execution is enabled, then open **Design** from the sidebar and allow the
plugin when asked.

Requirements: Amble `>=0.1.9 <1.0.0`. Agent tools require a host that advertises extension
tools. The phone app does not show Design.

## Known limit on the desktop app

Amble desktop 0.2.5 blocks scripts inside design previews. Designs that rely on scripts do not run
there, and selecting elements to edit them does not work. It needs a change in Amble.

## Updating

`amble plugin update` follows this repository's default branch, which has no built files, so the
update fails and the installed version stays as it is. To move to a newer version, remove the
plugin and install the newer commit.

## Uninstall

Remove the plugin in Settings > Plugins. Stored designs stay in the plugin's host data directory
and are retained on removal.
