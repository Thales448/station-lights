#!/usr/bin/env bash
# Remove the station-lights engine: the user service and the `station` command.
# Your settings (~/.config/station-lights) and state (~/.local/state/station-lights) are kept;
# delete those folders yourself to forget them. Remove the shell plugin with:
#   omarchy plugin remove io.github.thales448.station-lights
set -euo pipefail

systemctl --user disable --now station-lights.service station-lights-openrgb.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/station-lights.service" "$HOME/.config/systemd/user/station-lights-openrgb.service"
systemctl --user daemon-reload
rm -f "$HOME/.local/bin/station"

echo "station-lights engine removed."
