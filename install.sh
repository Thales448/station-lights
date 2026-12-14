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

# The engine, as a user service that starts with the graphical session.
cat >"$HOME/.config/systemd/user/station-lights.service" <<EOF
[Unit]
Description=station-lights: data-driven RGB for this machine
After=graphical-session.target
PartOf=graphical-session.target

[Service]
ExecStart=$BUN $ROOT/src/daemon.ts
Restart=on-failure
RestartSec=3

[Install]
WantedBy=graphical-session.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now station-lights.service

echo "station-lights engine installed and running. Try: station status"
echo "OpenRGB must run as a server (openrgb --server) for the lights to respond."
