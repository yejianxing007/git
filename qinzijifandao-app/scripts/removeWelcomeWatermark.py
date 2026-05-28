"""Remove bottom-right AI watermark from welcome.png."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

path = Path(__file__).resolve().parent.parent / 'src/assets/images/welcome.png'
img = Image.open(path).convert('RGB')
w, h = img.size

# 右下角「AI生成」区域
x0 = int(w * 0.52)
y0 = int(h * 0.90)
x1, y1 = w, h

# 用左下方草地纹理覆盖
src = img.crop((int(w * 0.15), int(h * 0.88), x0 - 10, y1))
src = src.resize((x1 - x0, y1 - y0), Image.Resampling.LANCZOS)
src = src.filter(ImageFilter.GaussianBlur(radius=1.2))
img.paste(src, (x0, y0))

# 边缘羽化融合
mask = Image.new('L', (x1 - x0, y1 - y0), 255)
draw = ImageDraw.Draw(mask)
draw.rectangle((0, 0, 24, y1 - y0), fill=180)
draw.rectangle((0, 0, x1 - x0, 18), fill=180)
img.paste(src, (x0, y0), mask)

img.save(path, quality=95)
print('OK', path)
