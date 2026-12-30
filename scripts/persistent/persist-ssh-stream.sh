#!/bin/sh
# Run ONLY from a U-Boot bash boot (init=/bin/bash), where the rootfs is
# mounted directly (no overlay). Writes sshd + free-sleep-stream into the
# lower rootfs so they survive reboots, then reboots.
set -e
mount -t proc proc /proc; mount -t sysfs sysfs /sys
mount -o remount,rw /
mkdir -p /mnt/p8; mountpoint -q /mnt/p8 || mount /dev/mmcblk0p8 /mnt/p8 -o rw,noatime
cp /mnt/p8/tracks/free-sleep/scripts/persistent/sshd.service /etc/systemd/system/
cp /mnt/p8/tracks/free-sleep/scripts/persistent/free-sleep-stream.service /etc/systemd/system/
printf 'AllowUsers root rewt\nAuthorizedKeysFile /home/root/ssh/authorized_keys\nChallengeResponseAuthentication no\nClientAliveCountMax 4\nClientAliveInterval 15\nCompression no\nListenAddress 0.0.0.0\nPasswordAuthentication yes\nPermitRootLogin yes\nPermitTTY yes\nPort 8822\nPubkeyAuthentication yes\nSubsystem sftp /usr/libexec/sftp-server\nUsePAM yes\n' > /etc/ssh/sshd_config
chmod 600 /etc/ssh/sshd_config
mkdir -p /home/root/ssh /var/run/sshd
cp /mnt/p8/tracks/pod_free_sleep.pub /home/root/ssh/authorized_keys
chmod 644 /home/root/ssh/authorized_keys
mkdir -p /etc/systemd/system/multi-user.target.wants
ln -sf ../sshd.service /etc/systemd/system/multi-user.target.wants/sshd.service
ln -sf ../free-sleep-stream.service /etc/systemd/system/multi-user.target.wants/free-sleep-stream.service
sync; umount /mnt/p8; mount -o remount,ro /; sync
echo "Persisted sshd + free-sleep-stream — rebooting..."
reboot -f
