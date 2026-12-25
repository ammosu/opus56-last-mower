#!/usr/bin/env bash
# 存階段總表：tools/history.sh 02_割草手感　（先用 tools/cap.mjs 全拍）
cd "$(dirname "$0")/.."; f=(); for n in $(cat tools/order.txt); do f+=("shots/now/$n.jpg"); done; python3 tools/sheet.py "shots/history/$1.jpg" 7 400 "${f[@]}"
