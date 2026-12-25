#!/usr/bin/env bash
# 三種自動玩法平行各跑一局（約 10 秒），輸出依序印出
cd "$(dirname "$0")/.."; for m in comply defy garden; do timeout 60 node tests/play.mjs $m > logs/play-$m.log 2>&1 & done; wait; cat logs/play-{comply,defy,garden}.log
