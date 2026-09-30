#!/usr/bin/env sh
cd "$(dirname "$0")"
export AETHEX_HEADLESS=1
exec node bridge.mjs
