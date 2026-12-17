# MESH+ for Linux

MESH+ for Linux starts the bundled Node.js server on loopback and opens the
interface in the default browser. It does not expose a server to the network.
Node.js is bundled, so a separate system Node installation is not needed.

## Supported systems

- Any modern 64-bit Linux distribution (Ubuntu, Debian, Fedora, Arch, openSUSE,
  ALT Linux, Linux Mint, Pop!_OS and others): universal portable `.tar.gz`
  archives for `x64` and `arm64`.
- Ubuntu 20.04 or newer, Debian 11 or newer and compatible distributions can
  also use `.deb` packages for `amd64` and `arm64` with desktop menu integration.

The desktop environment should provide `xdg-open`. If it is unavailable, the
launcher prints the local URL to the terminal.

## Install a Debian package

Download the package matching the computer architecture:

```bash
sudo apt install ./mesh-plus_2.0.0_amd64.deb
```

For ARM64, use `mesh-plus_2.0.0_arm64.deb`. Start MESH+ from the applications
menu or run `mesh-plus`.

## Use the universal archive on any Linux distribution

Extract the matching archive and run:

```bash
tar -xzf MESH-plus-Linux-x64-2.0.tar.gz
cd MESH-plus-Linux-x64-2.0
./mesh-plus
```

To install for the current user instead, run `./install.sh`. Files are installed
to `~/.local` by default. `MESH_PLUS_PREFIX` can select another prefix.

## Data and privacy

The local server listens only on `127.0.0.1`. Login session data is stored in
`~/.config/mesh-plus` with owner-only permissions; it is not included in the
application archive. Remove the application without deleting this directory to
keep the session, or delete it separately to sign out and clear local data.

MESH+ is an unofficial community project, not affiliated with or endorsed by
mos.ru or the Moscow Electronic School.
