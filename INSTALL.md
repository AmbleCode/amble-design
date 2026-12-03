# Install Amble (formerly Amble) Design

## Amble 0.1.10 (manual install)

Amble 0.1.10 has a fixed, bundled extension catalog, so a newly published add-on
does not appear under Settings > Extensions or Add-ons on that release. Install
from the downloaded folder instead.

1. Download `amble-design-0.1.0.zip` and `SHA256SUMS-amble-design.txt`.
2. Verify the archive:
   - Windows: `Get-FileHash .\amble-design-0.1.0.zip -Algorithm SHA256`
   - macOS: `shasum -a 256 amble-design-0.1.0.zip`
     The value must match the checksum file.
3. Extract the archive into a permanent folder on the computer that runs the
   Amble host. Do not install from a temporary or Downloads folder.
4. In Amble, open **Settings > Plugins** on that computer and review the source.
   Add-ons are trusted, unsandboxed code: server code runs with the daemon
   user's access.
5. Enable plugin execution if it is off, then install from source and enter the
   extracted folder path in the install field (it accepts a directory).
6. Open **Amble Design** from workspace panels, or **Open Amble Design** in
   Command Center. The sidebar **Design** screen ships in a later release.

Requirements: Amble `>=0.1.9 <0.3.0` and foundation `>=0.11.2 <0.12.0`. Agent
tools require a host that advertises extension tools. The live preview needs
Amble desktop or a browser; phones show an availability state.

## Later releases (public add-on list)

Clients that read the public add-on feed show Amble Design under
**Settings > Add-ons** after the release is published:

1. Open **Settings > Add-ons** and choose Refresh if the list already loaded.
2. Select **Amble Design**, review the source and trust notice, then install.
3. Enable it and open **Design** from the sidebar.

Listing and download are separate from installation. Nothing is installed,
enabled or run until you review the source and confirm on that computer.

## Uninstall

Remove the add-on in Settings > Add-ons (or Plugins on older releases). Stored
designs stay in the plugin's host data directory and are retained on removal.
