#!/usr/bin/env bash
# 改檔後先跑：全部原始碼語法檢查（約 1 秒）。tools/lint.sh
cd "$(dirname "$0")/.."; for f in src/*.js src/*/*.js tools/*.mjs tests/*.mjs; do node --check "$f" 2>&1 | head -4 & done; wait
