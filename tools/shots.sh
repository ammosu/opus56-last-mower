#!/usr/bin/env bash
# 平行拍鏡位：tools/shots.sh 輸出夾 a,b,c …　每個參數一個分頁，共用同一個瀏覽器（同時仍只有一個瀏覽器，最多給 4 組）
cd "$(dirname "$0")/.."; d=$1; shift; rm -f logs/ws.txt; node tools/browser.mjs & B=$!; trap 'kill $B 2>/dev/null; wait $B 2>/dev/null' EXIT
for i in $(seq 50); do [ -s logs/ws.txt ] && break; sleep .1; done; export WS=$(cat logs/ws.txt); P=()
for g in "$@"; do node tools/cap.mjs --dir "$d" --only "$g" | grep -v "^three\|^載入" & P+=($!); done; wait "${P[@]}"
