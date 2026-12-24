---
type: wiki
source: sample
tags:
  - wiki/pi
---
# Pi 5 setup

- Raspberry Pi OS Lite (64-bit), headless, SSH key only.
- NVMe boot via the M.2 HAT; `rpi-eeprom-config` → `BOOT_ORDER=0xf416`.
- Services: [[Syncthing]] for the vault folder, a nightly backup job.

See [[Pi Wiki]].
