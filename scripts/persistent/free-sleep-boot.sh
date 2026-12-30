#!/bin/sh
# Free Sleep persistent boot helper (ramoverlay Pods).
#
# All Free Sleep content lives on /persistent/tracks (direct ext4 mount on
# mmcblk0p8, the only fully persistent storage on ramoverlay firmware).
# /home and /persistent uppers are RAM tmpfs and are lost on reboot, so this
# recreates the bind mounts the server expects, every boot.
set -e

TRACKS=/persistent/tracks

# Free Sleep checkout
mkdir -p /home/dac/free-sleep
if [ -d "$TRACKS/free-sleep" ] && ! mountpoint -q /home/dac/free-sleep; then
    mount --bind "$TRACKS/free-sleep" /home/dac/free-sleep
fi

# Volta + Node
mkdir -p /home/dac/.volta
if [ -d "$TRACKS/volta" ] && ! mountpoint -q /home/dac/.volta; then
    mount --bind "$TRACKS/volta" /home/dac/.volta
fi

# Data (DB, lowdb, logs) — server .env.pod expects /persistent/free-sleep-data/
mkdir -p /persistent/free-sleep-data
if [ -d "$TRACKS/free-sleep-data" ] && ! mountpoint -q /persistent/free-sleep-data; then
    mount --bind "$TRACKS/free-sleep-data" /persistent/free-sleep-data
fi

# Biometrics venv (pip packages exceed the RAM overlay; lives on tracks).
mkdir -p /home/dac/venv
if [ -d "$TRACKS/venv" ] && ! mountpoint -q /home/dac/venv; then
    mount --bind "$TRACKS/venv" /home/dac/venv
fi

# SSH authorized_keys lives on tracks so key changes never need a bash-boot.
mkdir -p /home/root/ssh
if [ -f "$TRACKS/authorized_keys" ] && ! mountpoint -q /home/root/ssh/authorized_keys; then
    mount --bind "$TRACKS/authorized_keys" /home/root/ssh/authorized_keys
fi

# Wi-Fi watchdog: reconnect wlan0 when the weak upstairs signal drops it.
if [ -x "$TRACKS/wifi-watchdog.sh" ]; then
    pkill -f wifi-watchdog.sh 2>/dev/null || true
    nohup "$TRACKS/wifi-watchdog.sh" >"$TRACKS/wifi-watchdog.log" 2>&1 &
fi
