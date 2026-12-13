#!/usr/bin/env bash
# Wire station-lights into this machine: CLI on PATH, user service, top-bar widget.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

mkdir -p ~/.local/bin ~/.config/systemd/user ~/.config/omarchy/plugins
cat > ~/.local/bin/station <<EOF
#!/usr/bin/env bash
exec "$HOME/.bun/bin/bun" "$ROOT/src/cli.ts" "\$@"
EOF
chmod +x ~/.local/bin/station

ln -sf "$ROOT/systemd/station-lights.service" ~/.config/systemd/user/station-lights.service
systemctl --user daemon-reload
systemctl --user enable --now station-lights.service

# Quickshell won't load plugin modules through a symlink that leaves its config folder, so copy.
# Re-run ./install.sh after editing the widget.
PLUG=~/.config/omarchy/plugins/ro.station-lights
[ -L "$PLUG" ] && unlink "$PLUG"
mkdir -p "$PLUG" && cp -r "$ROOT/bar/ro.station-lights/." "$PLUG/"
if command -v omarchy >/dev/null; then
  omarchy plugin validate "$ROOT/bar/ro.station-lights"
  omarchy bar put ro.station-lights --section right || true
fi

echo "installed. try: station status"
