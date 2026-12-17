#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
LINUX="$ROOT/linux"
CLIENT="$ROOT/macOS/Resources/Server"
OUT="${1:-$ROOT/linux/dist}"
VERSION="${VERSION:-2.0.0}"
NODE_VERSION="${NODE_VERSION:-v22.24.0}"
BUILD_DATE="$(date -u +%Y-%m-%d)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for tool in curl tar npm; do
  command -v "$tool" >/dev/null || { echo "Missing required build tool: $tool" >&2; exit 1; }
done
if command -v sha256sum >/dev/null 2>&1; then
  sha256() { sha256sum "$@"; }
elif command -v shasum >/dev/null 2>&1; then
  sha256() { shasum -a 256 "$@"; }
else
  echo "Missing required build tool: sha256sum or shasum" >&2
  exit 1
fi

# Format selection: "auto" builds every format whose host tools are available.
FORMATS="${MESH_BUILD_FORMATS:-auto}"
have_format() {
  local format="$1"
  if [[ "$FORMATS" != "auto" ]]; then
    [[ " $FORMATS " == *" $format "* ]]
    return
  fi
  case "$format" in
    tar) return 0 ;;
    deb) command -v dpkg-deb >/dev/null 2>&1 ;;
    rpm) command -v rpmbuild >/dev/null 2>&1 ;;
    arch) [[ "$(uname -s)" == "Linux" ]] && command -v zstd >/dev/null 2>&1 && command -v bsdtar >/dev/null 2>&1 ;;
    *) return 1 ;;
  esac
}

mkdir -p "$OUT"
CHECKSUMS="$TMP/SHASUMS256.txt"
curl -fsSL "https://nodejs.org/dist/${NODE_VERSION}/SHASUMS256.txt" -o "$CHECKSUMS"

BUILT=()
record() {
  BUILT+=("$(basename "$1")")
}

build_deb() {
  local stage="$1" deb_arch="$2"
  local pkg="$TMP/deb-$deb_arch"
  mkdir -p "$pkg/DEBIAN" "$pkg/usr/lib/mesh-plus" "$pkg/usr/bin" \
    "$pkg/usr/share/applications" "$pkg/usr/share/icons/hicolor/512x512/apps" \
    "$pkg/usr/share/doc/mesh-plus"
  cp -a "$stage/runtime" "$stage/server" "$stage/packaging" "$pkg/usr/lib/mesh-plus/"
  install -m 755 "$LINUX/mesh-plus" "$pkg/usr/bin/mesh-plus"
  install -m 644 "$LINUX/packaging/mesh-plus.desktop" "$pkg/usr/share/applications/mesh-plus.desktop"
  install -m 644 "$ROOT/assets/mesh-plus-linux.png" "$pkg/usr/share/icons/hicolor/512x512/apps/mesh-plus.png"
  install -m 644 "$LINUX/README.md" "$pkg/usr/share/doc/mesh-plus/README.md"
  install -m 644 "$ROOT/LICENSE" "$pkg/usr/share/doc/mesh-plus/copyright"
  install -m 644 "$stage/docs/Node.js-LICENSE.txt" "$pkg/usr/share/doc/mesh-plus/Node.js-LICENSE.txt"
  cat > "$pkg/DEBIAN/control" <<EOF
Package: mesh-plus
Version: $VERSION
Section: education
Priority: optional
Architecture: $deb_arch
Maintainer: MESH+ contributors
Homepage: https://github.com/13Alexandr37/Mesh-Plus
Depends: python3, python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 | gir1.2-webkit2-4.0
Recommends: xdg-utils
Installed-Size: $(du -sk "$pkg/usr" | awk '{print $1}')
Description: MESH+ native school diary for Linux
 Native GTK window with WebKit2GTK and a bundled local MESH+ server.
 Grades, timetable, homework and analytics in a desktop application.
EOF
  cat > "$pkg/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi
exit 0
EOF
  cat > "$pkg/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || true
fi
exit 0
EOF
  chmod 755 "$pkg/DEBIAN" "$pkg/DEBIAN/postinst" "$pkg/DEBIAN/postrm"
  chmod 644 "$pkg/DEBIAN/control"
  local out="$OUT/mesh-plus_${VERSION}_${deb_arch}.deb"
  dpkg-deb --root-owner-group --build "$pkg" "$out" >/dev/null
  record "$out"
}

build_rpm() {
  local stage="$1" rpm_arch="$2" flavor="$3"
  local top="$TMP/rpmbuild-$flavor-$rpm_arch"
  local release="1"
  local requires="Requires: python3
Requires: python3-gobject
Requires: gtk3
Requires: webkit2gtk4.1"
  local extra_desc="Fedora, RHEL and compatible distributions"
  if [[ "$flavor" == "opensuse" ]]; then
    release="1.opensuse"
    requires="Requires: python3
Requires: python3-gobject
Requires: python3-gobject-Gdk
Requires: typelib-1_0-Gtk-3_0
Requires: typelib-1_0-WebKit2-4_1"
    extra_desc="openSUSE and SUSE Linux Enterprise"
  fi
  mkdir -p "$top/BUILD" "$top/RPMS" "$top/SOURCES" "$top/SPECS" "$top/SRPMS" "$top/BUILDROOT"
  cat > "$top/SPECS/mesh-plus.spec" <<EOF
Name: mesh-plus
Version: $VERSION
Release: $release
Summary: MESH+ native school diary for Linux
License: MIT
URL: https://github.com/13Alexandr37/Mesh-Plus
AutoReqProv: no
$requires

%description
Native GTK window with WebKit2GTK and a bundled local MESH+ server.
Grades, timetable, homework and analytics in a desktop application.
Packaged for $extra_desc.

%install
mkdir -p %{buildroot}/usr/lib/mesh-plus %{buildroot}/usr/bin
mkdir -p %{buildroot}/usr/share/applications
mkdir -p %{buildroot}/usr/share/icons/hicolor/512x512/apps
mkdir -p %{buildroot}/usr/share/doc/mesh-plus
cp -a %{stage_dir}/runtime %{stage_dir}/server %{stage_dir}/packaging %{buildroot}/usr/lib/mesh-plus/
install -m 755 %{stage_dir}/mesh-plus %{buildroot}/usr/bin/mesh-plus
install -m 644 %{stage_dir}/packaging/mesh-plus.desktop %{buildroot}/usr/share/applications/mesh-plus.desktop
install -m 644 %{stage_dir}/packaging/mesh-plus.png %{buildroot}/usr/share/icons/hicolor/512x512/apps/mesh-plus.png
install -m 644 %{stage_dir}/README.md %{buildroot}/usr/share/doc/mesh-plus/README.md
install -m 644 %{stage_dir}/docs/LICENSE %{buildroot}/usr/share/doc/mesh-plus/LICENSE
install -m 644 %{stage_dir}/docs/Node.js-LICENSE.txt %{buildroot}/usr/share/doc/mesh-plus/Node.js-LICENSE.txt

%post
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || :
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t /usr/share/icons/hicolor >/dev/null 2>&1 || :
fi

%postun
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || :
fi

%files
/usr/lib/mesh-plus
/usr/bin/mesh-plus
/usr/share/applications/mesh-plus.desktop
/usr/share/icons/hicolor/512x512/apps/mesh-plus.png
/usr/share/doc/mesh-plus

%changelog
* Wed Dec 16 2026 MESH+ contributors - $VERSION-$release
- Native GTK/WebKit2GTK desktop build with bundled Node.js server
EOF
  rpmbuild --define "_topdir $top" --define "stage_dir $stage" \
    --define "_build_id_links none" --target "$rpm_arch" -bb "$top/SPECS/mesh-plus.spec" >/dev/null
  local built
  built="$(find "$top/RPMS" -maxdepth 2 -type f -name 'mesh-plus-*.rpm' | head -n 1)"
  [[ -n "$built" ]] || { echo "RPM build failed for $flavor/$rpm_arch" >&2; exit 1; }
  local out="$OUT/$(basename "$built")"
  cp "$built" "$out"
  if [[ "$flavor" == "fedora" ]]; then
    # Keep the generic Fedora/RHEL filename from rpmbuild.
    :
  fi
  record "$out"
}

build_arch_pkg() {
  local stage="$1" arch="$2"
  local pkg="$TMP/arch-$arch"
  mkdir -p "$pkg/usr/lib/mesh-plus" "$pkg/usr/bin" "$pkg/usr/share/applications" \
    "$pkg/usr/share/icons/hicolor/512x512/apps" "$pkg/usr/share/doc/mesh-plus"
  cp -a "$stage/runtime" "$stage/server" "$stage/packaging" "$pkg/usr/lib/mesh-plus/"
  install -m 755 "$stage/mesh-plus" "$pkg/usr/bin/mesh-plus"
  install -m 644 "$stage/packaging/mesh-plus.desktop" "$pkg/usr/share/applications/mesh-plus.desktop"
  install -m 644 "$stage/packaging/mesh-plus.png" "$pkg/usr/share/icons/hicolor/512x512/apps/mesh-plus.png"
  install -m 644 "$stage/README.md" "$pkg/usr/share/doc/mesh-plus/README.md"
  install -m 644 "$stage/docs/LICENSE" "$pkg/usr/share/doc/mesh-plus/LICENSE"
  install -m 644 "$stage/docs/Node.js-LICENSE.txt" "$pkg/usr/share/doc/mesh-plus/Node.js-LICENSE.txt"
  local size
  size="$(du -sb "$pkg/usr" | awk '{print $1}')"
  cat > "$pkg/.PKGINFO" <<EOF
pkgname = mesh-plus
pkgbase = mesh-plus
pkgver = $VERSION-1
pkgdesc = MESH+ native school diary for Linux
url = https://github.com/13Alexandr37/Mesh-Plus
builddate = $(date +%s)
packager = MESH+ contributors
size = $size
arch = $arch
license = MIT
depend = python
depend = python-gobject
depend = gtk3
depend = webkit2gtk-4.1
optdepend = xdg-utils
EOF
  cat > "$pkg/.INSTALL" <<'EOF'
post_install() {
  update-desktop-database -q usr/share/applications 2>/dev/null || :
  gtk-update-icon-cache -q -t usr/share/icons/hicolor 2>/dev/null || :
}
post_upgrade() {
  post_install
}
post_remove() {
  update-desktop-database -q usr/share/applications 2>/dev/null || :
}
EOF
  (cd "$pkg" && LANG=C bsdtar -czf .MTREE --format=mtree \
    --options='!all,use-set,type,uid,gid,mode,time,size,md5,sha256,link' \
    .PKGINFO .INSTALL usr)
  local out="$OUT/mesh-plus-${VERSION}-1-${arch}.pkg.tar.zst"
  (cd "$pkg" && tar --owner=0 --group=0 --numeric-owner --sort=name -cf - .PKGINFO .INSTALL .MTREE usr \
    | zstd -q -19 -T0 -o "$out")
  record "$out"
}

for spec in "x64:amd64:amd64:x86_64:x86_64" "arm64:arm64:arm64:aarch64:aarch64"; do
  IFS=':' read -r NODE_ARCH DEB_ARCH RPM_ARCH ARCH_ARCH ARCH_PKG_ARCH <<< "$spec"
  NODE_TARBALL="node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
  NODE_URL="https://nodejs.org/dist/${NODE_VERSION}/${NODE_TARBALL}"
  EXPECTED="$(awk -v file="$NODE_TARBALL" '$2 == file { print $1; exit }' "$CHECKSUMS")"
  [[ -n "$EXPECTED" ]] || { echo "Node checksum not found for $NODE_TARBALL" >&2; exit 1; }

  curl -fsSL "$NODE_URL" -o "$TMP/$NODE_TARBALL"
  ACTUAL="$(sha256 "$TMP/$NODE_TARBALL" | awk '{print $1}')"
  [[ "$ACTUAL" == "$EXPECTED" ]] || { echo "Checksum verification failed: $NODE_TARBALL" >&2; exit 1; }

  STAGE="$TMP/stage-$NODE_ARCH"
  mkdir -p "$STAGE/runtime/bin" "$STAGE/server" "$STAGE/docs" "$STAGE/packaging"
  tar -xJf "$TMP/$NODE_TARBALL" -C "$TMP"
  NODE_EXTRACT="$TMP/node-${NODE_VERSION}-linux-${NODE_ARCH}"
  cp "$NODE_EXTRACT/bin/node" "$STAGE/runtime/bin/node"
  chmod 755 "$STAGE/runtime/bin/node"
  cp "$NODE_EXTRACT/LICENSE" "$STAGE/docs/Node.js-LICENSE.txt"
  cp "$CLIENT/server.js" "$CLIENT/app.js" "$CLIENT/styles.css" "$CLIENT/index.html" "$STAGE/server/"
  cp "$CLIENT/package.json" "$CLIENT/package-lock.json" "$STAGE/server/"
  (cd "$STAGE/server" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null)

  cp "$LINUX/mesh-plus" "$LINUX/install.sh" "$LINUX/uninstall.sh" "$STAGE/"
  cp "$LINUX/packaging/mesh-plus.desktop" "$STAGE/packaging/"
  cp "$ROOT/assets/mesh-plus-linux.png" "$STAGE/packaging/mesh-plus.png"
  cp "$LINUX/README.md" "$STAGE/README.md"
  cp "$ROOT/LICENSE" "$STAGE/docs/LICENSE"
  chmod 755 "$STAGE/mesh-plus" "$STAGE/install.sh" "$STAGE/uninstall.sh"

  if have_format tar; then
    SHORT_VERSION="${VERSION%.*}"
    TAR_NAME="MESH-plus-Linux-${NODE_ARCH}-${SHORT_VERSION}.tar.gz"
    PORTABLE_NAME="MESH-plus-Linux-${NODE_ARCH}-${SHORT_VERSION}"
    PORTABLE_ROOT="$TMP/$PORTABLE_NAME"
    mkdir -p "$PORTABLE_ROOT"
    cp -a "$STAGE/." "$PORTABLE_ROOT/"
    COPYFILE_DISABLE=1 tar -czf "$OUT/$TAR_NAME" -C "$TMP" "$PORTABLE_NAME"
    record "$OUT/$TAR_NAME"
  fi
  if have_format deb; then
    build_deb "$STAGE" "$DEB_ARCH"
  fi
  if have_format rpm; then
    build_rpm "$STAGE" "$RPM_ARCH" fedora
    build_rpm "$STAGE" "$RPM_ARCH" opensuse
  fi
  if have_format arch; then
    build_arch_pkg "$STAGE" "$ARCH_PKG_ARCH"
  fi
done

(
  cd "$OUT"
  rm -f SHA256SUMS.txt
  printf '%s\n' "${BUILT[@]}" | sort -u | while IFS= read -r name; do
    [[ -f "$name" ]] || continue
    sha256 "$name"
  done > SHA256SUMS.txt
)
echo "Linux packages built in: $OUT"
ls -1 "$OUT"
