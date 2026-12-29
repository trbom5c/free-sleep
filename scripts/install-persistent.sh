#!/bin/bash
# install-persistent.sh — Free Sleep installer for ramoverlay Pods
# (Pod 3 non-SD, FCC 2AYXT61100001, DEV-2887 overlay firmware).
#
# Why this exists: on this firmware `/` and `/persistent` uppers are a
# 200M RAM tmpfs. Only `/persistent/tracks` (direct ext4 mount on
# mmcblk0p8) and a hardcoded file list survive reboot. The stock
# install.sh puts code in /home and units in /etc — both lost on reboot.
# This installer puts all content on /persistent/tracks and writes boot
# units into the lower rootfs (mmcblk0p5) via a U-Boot bash boot.
#
# Usage:
#   Phase 1 (normal boot, root shell via serial/Atom console):
#       sh /home/dac/free-sleep/scripts/install-persistent.sh phase1
#       (or run it from the fork checkout on the Pod)
#   Phase 2 (U-Boot bash boot, init=/bin/bash): 
#       sh /persistent/tracks/boot-staging/install-persistent-phase2.sh
#
# After phase 2, reboot normally. Free Sleep starts automatically,
# Franken connects, and the Wi-Fi watchdog runs. No manual steps.
set -e

TRACKS=/persistent/tracks
USERNAME=dac
COMMIT=${COMMIT:-main}

phase1() {
    echo "== Phase 1: install content on $TRACKS =="
    mkdir -p "$TRACKS" "$TRACKS/boot-staging"
    if [ ! -d "$TRACKS/free-sleep/.git" ] && [ ! -d "$TRACKS/free-sleep/server" ]; then
        echo "Downloading Free Sleep ($COMMIT)..."
        curl -fsSL -o /tmp/fs.tar.gz \
            "https://codeload.github.com/trbom5c/free-sleep/tar.gz/$COMMIT"
        tar -xzf /tmp/fs.tar.gz -C "$TRACKS"
        mv "$TRACKS/free-sleep-$COMMIT" "$TRACKS/free-sleep" 2>/dev/null \
            || mv "$TRACKS"/free-sleep-* "$TRACKS/free-sleep"
        rm -f /tmp/fs.tar.gz
    fi
    mkdir -p "$TRACKS/volta" "$TRACKS/free-sleep-data/logs" \
             "$TRACKS/free-sleep-data/lowdb"
    chown -R "$USERNAME:$USERNAME" "$TRACKS/free-sleep" "$TRACKS/volta" \
             "$TRACKS/free-sleep-data"
    chmod 770 "$TRACKS/free-sleep-data"

    echo "== Volta + Node 24.11.0 =="
    if [ ! -x "$TRACKS/volta/tools/image/node/24.11.0/bin/node" ]; then
        su - "$USERNAME" -c "export VOLTA_HOME=$TRACKS/volta; \
            curl -fsSL https://get.volta.sh | bash"
        su - "$USERNAME" -c "export VOLTA_HOME=$TRACKS/volta; \
            export PATH=$TRACKS/volta/bin:\$PATH; volta install node@24.11.0"
    fi

    echo "== npm install (server) =="
    su - "$USERNAME" -c "export VOLTA_HOME=$TRACKS/volta; \
        export PATH=$TRACKS/volta/bin:\$PATH; \
        export npm_config_cache=/tmp/npm-cache; \
        cd $TRACKS/free-sleep/server && npm install"

    echo "== Data dir + migrations (via bind mount) =="
    mkdir -p /persistent/free-sleep-data
    mountpoint -q /persistent/free-sleep-data \
        || mount --bind "$TRACKS/free-sleep-data" /persistent/free-sleep-data
    echo -n /persistent/deviceinfo/dac.sock > /persistent/free-sleep-data/dac_sock_path.txt
    su - "$USERNAME" -c "export VOLTA_HOME=$TRACKS/volta; \
        export PATH=$TRACKS/volta/bin:\$PATH; \
        cd $TRACKS/free-sleep/server && npm run migrate deploy"

    echo "== Stage boot units + phase 2 =="
    cp "$TRACKS/free-sleep/scripts/persistent/free-sleep-boot.sh" \
       "$TRACKS/boot-staging/"
    cp "$TRACKS/free-sleep/scripts/persistent/free-sleep-boot.service" \
       "$TRACKS/boot-staging/"
    cp "$TRACKS/free-sleep/scripts/persistent/free-sleep.service" \
       "$TRACKS/boot-staging/"
    cp "$TRACKS/free-sleep/scripts/persistent/free-sleep-stream.service" \
       "$TRACKS/boot-staging/"
    cp "$TRACKS/free-sleep/scripts/install-persistent.sh" \
       "$TRACKS/boot-staging/"
    cat > "$TRACKS/boot-staging/install-persistent-phase2.sh" <<'EOF'
#!/bin/sh
# Phase 2 — run ONLY from a U-Boot bash boot (init=/bin/bash), where the
# rootfs is mounted directly (no overlay). Writes boot units into the
# lower rootfs and masks stock services that compete for dac.sock.
set -e
mount -t proc proc /proc; mount -t sysfs sysfs /sys
mount -o remount,rw /
mkdir -p /mnt/p8; mount /dev/mmcblk0p8 /mnt/p8 -o rw,noatime
cp /mnt/p8/tracks/boot-staging/free-sleep-boot.sh /usr/local/bin/
cp /mnt/p8/tracks/boot-staging/free-sleep-boot.service /etc/systemd/system/
cp /mnt/p8/tracks/boot-staging/free-sleep.service /etc/systemd/system/
cp /mnt/p8/tracks/boot-staging/free-sleep-stream.service /etc/systemd/system/
chmod 755 /usr/local/bin/free-sleep-boot.sh
mkdir -p /etc/systemd/system/multi-user.target.wants
ln -sf ../free-sleep-boot.service /etc/systemd/system/multi-user.target.wants/free-sleep-boot.service
ln -sf ../free-sleep.service /etc/systemd/system/multi-user.target.wants/free-sleep.service
ln -sf ../free-sleep-stream.service /etc/systemd/system/multi-user.target.wants/free-sleep-stream.service
for unit in dac.service swupdate.service swupdate.socket \
            swupdate-progress.service vector.service telegraf.service \
            defibrillator.service; do
    ln -sf /dev/null "/etc/systemd/system/$unit"
done
sync; umount /mnt/p8; mount -o remount,ro /; sync
echo "Phase 2 complete — rebooting..."
reboot -f
EOF
    chmod 755 "$TRACKS/boot-staging/install-persistent-phase2.sh"
    echo "== Phase 1 done. Power-cycle, interrupt U-Boot, boot init=/bin/bash,"
    echo "   then run: sh /persistent/tracks/boot-staging/install-persistent-phase2.sh"
}

case "${1:-}" in
    phase1) phase1 ;;
    *) echo "Usage: $0 phase1"; exit 1 ;;
esac
