"""Generate launcher icons for 童之盾 apps."""
import os, json
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PARENT_COLOR = (74, 144, 226)
PARENT_COLOR_DARK = (41, 98, 200)
CHILD_COLOR = (76, 175, 80)
CHILD_COLOR_DARK = (46, 125, 50)

ANDROID_SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
ANDROID_ADAPTIVE = {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}

IOS_SIZES = [
    (20, 2, 'iphone'), (20, 3, 'iphone'),
    (29, 2, 'iphone'), (29, 3, 'iphone'),
    (40, 2, 'iphone'), (40, 3, 'iphone'),
    (60, 2, 'iphone'), (60, 3, 'iphone'),
    (76, 2, 'ipad'), (83.5, 2, 'ipad'),
    (1024, 1, 'ios-marketing'),
]


def draw_shield(draw, size, color, dark_color, pad_ratio=0.15):
    """Draw a shield shape centered in a square canvas."""
    w = h = size
    pad = int(size * pad_ratio)
    cx, cy = w / 2, h / 2

    top_y = pad
    bottom_y = h - pad * 0.6
    tw = (w / 2 - pad) * 0.95
    mtw = (w / 2 - pad) * 0.85
    mbw = (w / 2 - pad) * 0.50

    right = [
        (cx - tw, top_y),
        (cx + tw, top_y),
        (cx + mtw, cy * 0.82),
        (cx + mbw, cy * 1.28),
        (cx, bottom_y),
    ]
    left = [(2 * cx - x, y) for x, y in reversed(right[:-1])]
    path = right + left

    draw.polygon(path, fill=color)

    # Inner highlight
    hr = 0.7
    h_right = [
        (cx - tw * hr, top_y + pad * 0.8),
        (cx + tw * hr, top_y + pad * 0.8),
        (cx + mtw * hr, cy * 0.78),
        (cx, cy * 0.8),
    ]
    h_left = [(2 * cx - x, y) for x, y in reversed(h_right[:-1])]
    hl = tuple(min(c + 50, 255) for c in color)
    draw.polygon(h_right + h_left, fill=hl)

    # Border
    bw = max(1, int(size * 0.02))
    draw.polygon(right + left, outline=dark_color, width=bw)


def make_icon(size, color, dark_color):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw_shield(ImageDraw.Draw(img), size, color, dark_color)
    return img


def make_adaptive_fg(size, color, dark_color):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    inner = int(size * 0.6667)
    offset = (size - inner) // 2
    shield = make_icon(inner, (255, 255, 255), dark_color)
    img.paste(shield, (offset, offset), shield)
    return img


def make_round_icon(size, color, dark_color):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    m = int(size * 0.08)
    ImageDraw.Draw(img).ellipse([m, m, size - m, size - m], fill=color)
    ss = int(size * 0.6)
    s = make_icon(ss, (240, 240, 240), (255, 255, 255))
    off = (size - ss) // 2
    img.paste(s, (off, off), s)
    return img


def gen_android(res_path, color, dark_color):
    # Classic launcher icons
    for density, px in ANDROID_SIZES.items():
        d = os.path.join(res_path, f'mipmap-{density}')
        os.makedirs(d, exist_ok=True)
        make_icon(px, color, dark_color).save(os.path.join(d, 'ic_launcher.png'), 'PNG')
        make_round_icon(px, color, dark_color).save(os.path.join(d, 'ic_launcher_round.png'), 'PNG')

    # Adaptive icon foregrounds (need higher res per density)
    for density, px in ANDROID_ADAPTIVE.items():
        d = os.path.join(res_path, f'drawable-{density}')
        os.makedirs(d, exist_ok=True)
        make_adaptive_fg(px, color, dark_color).save(os.path.join(d, 'ic_launcher_foreground.png'), 'PNG')

    # Background
    d = os.path.join(res_path, 'drawable')
    os.makedirs(d, exist_ok=True)
    Image.new('RGB', (108, 108), color).save(os.path.join(d, 'ic_launcher_background.png'), 'PNG')

    # Adaptive XML
    d = os.path.join(res_path, 'mipmap-anydpi-v26')
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, 'ic_launcher.xml'), 'w', encoding='utf-8') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@drawable/ic_launcher_background"/>\n    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n</adaptive-icon>\n')


def gen_ios(appiconset_path, color, dark_color):
    os.makedirs(appiconset_path, exist_ok=True)
    contents = {"images": [], "info": {"author": "xcode", "version": 1}}
    seen = set()

    for logical_pt, scale, idiom in IOS_SIZES:
        px = int(logical_pt * scale)
        if logical_pt == int(logical_pt):
            size_str = f'{int(logical_pt)}x{int(logical_pt)}'
        else:
            size_str = f'{str(logical_pt).replace(".", "_")}x{str(logical_pt).replace(".", "_")}'

        if scale == 1:
            fname = f'icon-{int(logical_pt)}.png'
        elif logical_pt == int(logical_pt):
            fname = f'icon-{int(logical_pt)}@{int(scale)}x.png'
        else:
            fname = f'icon-{str(logical_pt).replace(".", "_")}@{int(scale)}x.png'

        make_icon(px, color, dark_color).save(os.path.join(appiconset_path, fname), 'PNG')

        key = (size_str, f'{int(scale)}x')
        if key not in seen:
            seen.add(key)
            contents['images'].append({
                'size': size_str,
                'idiom': idiom,
                'scale': f'{int(scale)}x',
                'filename': fname,
            })

    with open(os.path.join(appiconset_path, 'Contents.json'), 'w', encoding='utf-8') as f:
        json.dump(contents, f, indent=2)


# Generate
PARENT_RES = os.path.join(ROOT, 'packages', 'parent-app', 'android', 'app', 'src', 'main', 'res')
CHILD_RES = os.path.join(ROOT, 'packages', 'child-app', 'android', 'app', 'src', 'main', 'res')
PARENT_IOS = os.path.join(ROOT, 'packages', 'parent-app', 'ios', 'TongZhiDunParent', 'Images.xcassets', 'AppIcon.appiconset')
CHILD_IOS = os.path.join(ROOT, 'packages', 'child-app', 'ios', 'TongZhiDunChild', 'Images.xcassets', 'AppIcon.appiconset')

print('Generating parent app icons (blue)...')
gen_android(PARENT_RES, PARENT_COLOR, PARENT_COLOR_DARK)
gen_ios(PARENT_IOS, PARENT_COLOR, PARENT_COLOR_DARK)

print('Generating child app icons (green)...')
gen_android(CHILD_RES, CHILD_COLOR, CHILD_COLOR_DARK)
gen_ios(CHILD_IOS, CHILD_COLOR, CHILD_COLOR_DARK)

print('Done! All icons generated.')
