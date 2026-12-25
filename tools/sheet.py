#!/usr/bin/env python3
"""把資料夾裡的截圖拼成總表：python3 tools/sheet.py 輸出.jpg 欄數 格寬 檔案… （超過 500 KB 會自動降品質）"""
import sys, os
from PIL import Image, ImageDraw, ImageFont
out, cols, cw, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
ims = []
for f in files:
    im = Image.open(f).convert('RGB'); ch = round(cw * 9 / 16); r = min(cw / im.width, ch / im.height) if im.height > im.width else max(cw / im.width, ch / im.height)
    im = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))), Image.LANCZOS); t = Image.new('RGB', (cw, ch), (12, 14, 12)); t.paste(im, ((cw - im.width) // 2, (ch - im.height) // 2)); ims.append((os.path.basename(f)[:-4], t))
ch = round(cw * 9 / 16); rows = -(-len(ims) // cols); S = Image.new('RGB', (cols * cw, rows * ch)); d = ImageDraw.Draw(S)
for i, (n, t) in enumerate(ims):
    x, y = i % cols * cw, i // cols * ch; S.paste(t, (x, y)); d.rectangle((x, y, x + 7 * len(n) + 6, y + 13), fill=(0, 0, 0)); d.text((x + 3, y + 1), n, fill=(255, 255, 255))
q = 86
while True:
    S.save(out, quality=q); 
    if os.path.getsize(out) < 500_000 or q < 30: break
    q -= 6
print(out, S.size, os.path.getsize(out) // 1024, 'KB')
