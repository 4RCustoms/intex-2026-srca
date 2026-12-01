#!/bin/bash
# The site runs on a t3.micro (1 GB of memory). `npm install` during a deploy
# can run out of memory on that size, so add 2 GB of swap space once per
# instance. Costs nothing; if deploys still fail on memory, move to t3.small.
set -euo pipefail
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
fi
# Turn it on if it is not already (a reboot turns it off).
swapon --show | grep -q '^/swapfile' || swapon /swapfile
