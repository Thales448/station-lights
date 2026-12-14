#!/usr/bin/env bash
# Set up the station-lights engine for the current user: the `station` command and a
# systemd user service that runs the engine from this folder. No root, no downloads.
# The shell plugin itself (bar widget and music strip) is installed by Omarchy:
#   omarchy plugin add <this repo's git URL> --enable
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

missing=()
BUN="$(command -v bun || true)"
[[ -z $BUN && -x $HOME/.bun/bin/bun ]] && BUN="$HOME/.bun/bin/bun"
[[ -n $BUN ]] || missing+=("bun (pacman -S bun, or https://bun.sh)")
command -v openrgb >/dev/null || missing+=("openrgb (pacman -S openrgb)")
command -v cava >/dev/null || missing+=("cava, for the music theme (pacman -S cava)")
if (( ${#missing[@]} )); then
  printf 'station-lights needs:\n' >&2
  printf '  - %s\n' "${missing[@]}" >&2
  [[ -n $BUN ]] || exit 1
  echo "continuing without the optional ones" >&2
fi

mkdir -p "$HOME/.local/bin" "$HOME/.config/systemd/user"

# The CLI, pinned to this folder and this bun.
cat >"$HOME/.local/bin/station" <<EOF
#!/usr/bin/env bash
exec "$BUN" "$ROOT/src/cli.ts" "\$@"
EOF
chmod +x "$HOME/.local/bin/station"

# OpenRGB as a headless server on 127.0.0.1 only, started at login so the lights come back after a
# reboot. If something else already runs an OpenRGB server on port 6742, this one exits and the
# engine uses that one instead.
OPENRGB="$(command -v openrgb || echo /usr/bin/openrgb)"
cat >"$HOME/.config/systemd/user/station-lights-openrgb.service" <<EOF
[Unit]
Description=OpenRGB server for station-lights
After=graphical-session.target
PartOf=graphical-session.target

[Service]
ExecStart=$OPENRGB --server --server-host 127.0.0.1 --server-port 6742
Restart=on-failure
RestartSec=5

[Install]
WantedBy=graphical-session.target
EOF

# The engine, as a user service that starts with the graphical session, after OpenRGB.
cat >"$HOME/.config/systemd/user/station-lights.service" <<EOF
[Unit]
Description=station-lights: data-driven RGB for this machine
After=graphical-session.target station-lights-openrgb.service
Wants=station-lights-openrgb.service
PartOf=graphical-session.target

[Service]
ExecStart=$BUN $ROOT/src/daemon.ts
Restart=on-failure
RestartSec=3

[Install]
WantedBy=graphical-session.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now station-lights-openrgb.service station-lights.service

echo "station-lights engine installed and running, with its own OpenRGB server. Try: station status"
