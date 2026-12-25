#!/usr/bin/env bash
# 全部數值測試平行跑（各自一個 node 行程，最多同時 5 個，避免吃光記憶體）
cd "$(dirname "$0")/.."; mkdir -p logs/t; t0=$(date +%s)
printf '%s\n' "unit.mjs nan" "unit.mjs area" "unit.mjs eco" "unit.mjs minute" "unit.mjs drought" "unit.mjs sky" "unit.mjs nomow" "unit.mjs cutway" "unit.mjs ground" "unit.mjs roots" "unit.mjs save" "unit.mjs care" "governor.mjs all" "play.mjs comply" "play.mjs defy" "play.mjs garden" | xargs -P 5 -L 1 sh -c 'timeout 70 node tests/$0 $1 > logs/t/$0-$1.log 2>&1 || echo "失敗　$0 $1（結束碼 $?）" >> logs/t/$0-$1.log'
cat logs/t/unit*.log logs/t/governor*.log; grep -h '^\[\|失敗　play\|Error' logs/t/play*.log
echo "失敗數 $(cat logs/t/*.log | grep -c '^失敗')，耗時 $(( $(date +%s) - t0 )) 秒"
