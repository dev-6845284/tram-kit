from PIL import Image, ImageDraw, ImageFont
import shutil
def opt(src, dst):
    im = Image.open(src).convert('RGB')
    q = im.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    q.save(dst, optimize=True)
opt('g-light/shot.png', 'media/light.png')
opt('s-dark/shot.png', 'media/dark-note.png')
opt('s-cvd/shot.png', 'media/colour-blind.png')
opt('s-text/shot.png', 'media/text-size-150.png')
box = (150, 182, 810, 596)
a = Image.open('g-light/shot.png').convert('RGB').crop(box)
b = Image.open('g-lighthc/shot.png').convert('RGB').crop(box)
w, h = a.size; bar = 30; gap = 12
out = Image.new('RGB', (w * 2 + gap, h + bar), (255, 255, 255))
out.paste(a, (0, bar)); out.paste(b, (w + gap, bar))
d = ImageDraw.Draw(out)
d.rectangle([w, 0, w + gap - 1, h + bar], fill=(208, 215, 222))
try: f = ImageFont.truetype('DejaVuSans-Bold.ttf', 15)
except Exception: f = ImageFont.load_default()
d.text((12, 7), 'High contrast graph: Off', fill=(31, 35, 40), font=f)
d.text((w + gap + 12, 7), 'High contrast graph: On', fill=(31, 35, 40), font=f)
out.save('hc-raw.png'); opt('hc-raw.png', 'media/high-contrast.png')
