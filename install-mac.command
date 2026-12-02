#!/bin/bash
# Installs the KeyLab Essential mk3 device into Fender Studio Pro 8 (and Studio One 6/7, if present).
# Double-click in Finder, or run:  bash install-mac.command
# Quit Studio Pro first - devices are only read at startup.

set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/Arturia/KeyLab Essential mk3"
SUPPORT="$HOME/Library/Application Support"

if [ ! -f "$SRC/KeyLabEssentialMk3.device" ]; then
    echo "Cannot find the device files next to this installer ($SRC)."
    exit 1
fi

found=0
for profile in "$SUPPORT"/Fender/Studio\ Pro* "$SUPPORT"/PreSonus/Studio\ One*; do
    [ -d "$profile" ] || continue
    target="$profile/User Devices/Arturia/KeyLab Essential mk3"
    mkdir -p "$target"
    cp -f "$SRC"/* "$target"/
    echo "Installed -> $target"
    found=1
done

if [ "$found" = "0" ]; then
    echo "No Studio Pro / Studio One user folder found under:"
    echo "  $SUPPORT/Fender  or  $SUPPORT/PreSonus"
    echo "Start Studio Pro once, quit it, and run this again - or copy the folder"
    echo "  Arturia/KeyLab Essential mk3"
    echo "into  <your profile>/User Devices/  by hand."
    exit 1
fi

echo
echo "Done. Start Studio Pro, then open Preferences (Cmd+,) > External Devices > Add..."
echo "and pick  Arturia > KeyLab Essential mk3."
