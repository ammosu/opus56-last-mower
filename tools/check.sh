#!/usr/bin/env bash
# 一次跑完全部檢查。先 build，瀏覽器測 build 出來的成品（5229），所以跑的時候可以繼續改原始碼。
# 四條線平行：數值測試→聲音→介面｜新手→漏記憶體｜玩壞→粒子→情緒｜整局→鏡位。全部共用同一個瀏覽器（tools/browser.mjs）。
cd "$(dirname "$0")/.."; mkdir -p logs; S=$SECONDS
bash tools/lint.sh | tee logs/lint.log; [ -s logs/lint.log ] && { echo '語法錯誤'; exit 1; }
npx vite build > logs/build.log 2>&1 || { tail -20 logs/build.log; echo "build 失敗"; exit 1; }
setsid node node_modules/vite/bin/vite.js preview --port 5229 --strictPort > logs/preview.log 2>&1 & V=$!
trap 'kill $V 2>/dev/null' EXIT
for i in $(seq 50); do curl -sf -o /dev/null http://127.0.0.1:5229/ && break; sleep .1; done
rm -f logs/ws.txt; setsid node tools/browser.mjs > logs/browser.log 2>&1 & B=$!
trap 'kill $V $B $M 2>/dev/null' EXIT
for i in $(seq 100); do [ -s logs/ws.txt ] && break; sleep .1; done
export PORT=5229 WS=$(cat logs/ws.txt)
run() { local n=$1; shift; timeout 90 "$@" > logs/$n.log 2>&1; echo "exit $?" >> logs/$n.log; }
CG=/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup); (m=0; while sleep .5; do c=$(cat $CG/memory.current 2>/dev/null || echo 0); [ $c -gt $m ] && { m=$c; echo "$((m/1048576)) MiB（其中檔案快取 $(awk '/^file /{print int($2/1048576)}' $CG/memory.stat)）" > logs/mem.txt; }; done) & M=$!
rm -f logs/abuse.log; (run abuse node tools/abuse.mjs; run particles node tools/particles.mjs; run emote node tools/emote.mjs) & D=$!
for i in $(seq 250); do grep -q 起步量完 logs/abuse.log 2>/dev/null && break; sleep .1; done # 載入與起步時間要在安靜時量，數值測試與其他分頁都等它載完（否則量到的是自己搶自己的 CPU）
(run test bash tools/test.sh; run audio node tools/audio.mjs; run ui node tools/ui.mjs) & A=$!
(run novice node tools/novice.mjs cut,leaf 45; run leak node tools/leak.mjs 10) & C=$!
(run play node tools/playthru.mjs comply,defy,garden; run cap node tools/cap.mjs ${CAPDIR:+--dir $CAPDIR}) & E=$!
wait $A $C $D $E
echo "── build"; grep -i 'kB\|error\|warn' logs/build.log
echo "── 數值　通過 $(grep -c '^通過' logs/test.log) 項"; grep '^失敗　\|^未' logs/test.log; tail -2 logs/test.log
echo "── 鏡位　$(grep -c '△' logs/cap.log) 個"; grep -v '△' logs/cap.log
echo "── 整局"; grep -i 'console\|pageerror\|結局=.*錯誤\|^exit' logs/play.log
echo "── 新手（只看畫面）"; grep -v '　\[' logs/novice.log
[ -f logs/abuse.log ] && { echo "── 玩壞"; cat logs/abuse.log; }
echo "── 粒子畫得到"; cat logs/particles.log
echo "── 情緒觸發"; cat logs/emote.log
echo "── 介面"; grep -v "^通過" logs/ui.log; echo "── 聲音"; grep "聲音檢查\|^失敗\|console\|error\|^exit\|每 4 秒" logs/audio.log
echo "── 漏記憶體"; cat logs/leak.log
echo "全部耗時 $((SECONDS-S)) 秒，記憶體峰值 $(cat logs/mem.txt)，上限 11264"
