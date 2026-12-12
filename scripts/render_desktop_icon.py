from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "interface" / "electron" / "assets"
SIZE = 512
SCALE = 3


def scaled_box(box):
    return tuple(round(value * SCALE) for value in box)


def main():
    DESTINATION.mkdir(parents=True, exist_ok=True)
    background = Image.new("RGB", (SIZE, SIZE))
    pixels = background.load()
    for y in range(SIZE):
        blend = y / (SIZE - 1)
        color = tuple(round(start + (end - start) * blend) for start, end in zip((14, 24, 45), (6, 9, 21)))
        for x in range(SIZE):
            pixels[x, y] = color

    image = background.resize((SIZE * SCALE, SIZE * SCALE), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", image.size)
    ImageDraw.Draw(mask).rounded_rectangle(scaled_box((0, 0, SIZE, SIZE)), radius=112 * SCALE, fill=255)
    image.putalpha(mask)

    glow = Image.new("RGBA", image.size)
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(scaled_box((135, 120, 377, 420)), fill=(34, 211, 238, 82))
    glow_draw.ellipse(scaled_box((102, 207, 165, 300)), fill=(124, 58, 237, 60))
    glow_draw.ellipse(scaled_box((347, 207, 410, 300)), fill=(124, 58, 237, 60))
    glow = glow.filter(ImageFilter.GaussianBlur(24 * SCALE))
    image = Image.alpha_composite(image, glow)
    draw = ImageDraw.Draw(image)

    draw.ellipse(scaled_box((51, 51, 461, 461)), outline=(31, 48, 77, 255), width=2 * SCALE)
    draw.ellipse(scaled_box((72, 72, 440, 440)), outline=(27, 41, 66, 255), width=2 * SCALE)
    draw.arc(scaled_box((101, 101, 411, 411)), 198, 250, fill=(34, 211, 238, 230), width=5 * SCALE)
    draw.arc(scaled_box((101, 101, 411, 411)), 20, 72, fill=(139, 92, 246, 230), width=5 * SCALE)

    draw.line([scaled_box((256, 91)), scaled_box((256, 133))], fill=(103, 232, 249, 255), width=9 * SCALE)
    draw.line([scaled_box((237, 132)), scaled_box((275, 132))], fill=(103, 232, 249, 255), width=8 * SCALE)
    draw.ellipse(scaled_box((245, 76, 267, 98)), fill=(34, 211, 238, 255))

    draw.rounded_rectangle(scaled_box((101, 197, 149, 305)), radius=22 * SCALE, fill=(139, 92, 246, 255))
    draw.rounded_rectangle(scaled_box((363, 197, 411, 305)), radius=22 * SCALE, fill=(139, 92, 246, 255))
    draw.rounded_rectangle(
        scaled_box((126, 145, 386, 377)),
        radius=79 * SCALE,
        fill=(23, 41, 68, 255),
        outline=(91, 127, 165, 255),
        width=4 * SCALE,
    )
    draw.rounded_rectangle(
        scaled_box((157, 180, 355, 340)),
        radius=42 * SCALE,
        fill=(8, 20, 38, 255),
        outline=(43, 73, 106, 255),
        width=3 * SCALE,
    )

    eye = (103, 232, 249, 255)
    draw.rounded_rectangle(scaled_box((190, 224, 225, 281)), radius=17 * SCALE, fill=eye)
    draw.rounded_rectangle(scaled_box((287, 224, 322, 281)), radius=17 * SCALE, fill=eye)
    draw.arc(scaled_box((218, 278, 294, 321)), 8, 172, fill=(196, 181, 253, 255), width=8 * SCALE)
    draw.arc(scaled_box((169, 148, 343, 205)), 204, 336, fill=(207, 250, 254, 145), width=4 * SCALE)
    draw.ellipse(scaled_box((135, 244, 149, 258)), fill=(224, 242, 254, 255))
    draw.ellipse(scaled_box((363, 244, 377, 258)), fill=(224, 242, 254, 255))
    draw.line([scaled_box((256, 358)), scaled_box((256, 375))], fill=(34, 211, 238, 230), width=6 * SCALE)

    image.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(DESTINATION / "jarvis.png", optimize=True)
    image.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(
        DESTINATION / "jarvis.ico",
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
    )


if __name__ == "__main__":
    main()
