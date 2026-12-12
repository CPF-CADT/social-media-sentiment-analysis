"""Frequency-based word clouds, with a Pillow fallback when wordcloud is absent."""
import numpy as np
from matplotlib import colormaps, font_manager
from PIL import Image, ImageDraw, ImageFont


def draw_frequency_cloud(ax, frequencies, cmap='Reds', seed=42, max_words=70):
    if not frequencies:
        ax.text(0.5, 0.5, 'No eligible words', ha='center', va='center')
        ax.axis('off')
        return
    try:
        from wordcloud import WordCloud
    except ImportError:
        WordCloud = None
    if WordCloud is not None:
        cloud = WordCloud(width=850, height=500, background_color='white',
                          colormap=cmap, max_words=max_words, random_state=seed,
                          collocations=False).generate_from_frequencies(frequencies)
        ax.imshow(cloud, interpolation='bilinear')
    else:
        # Use actual training-word counts for size; avoid collisions between words.
        width, height = 850, 500
        canvas = Image.new('RGB', (width, height), 'white')
        occupied = np.zeros((height, width), dtype=bool)
        rng = np.random.default_rng(seed)
        font_path = font_manager.findfont('DejaVu Sans')
        ranked = sorted(frequencies.items(), key=lambda item: (-item[1], item[0]))[:max_words]
        largest = ranked[0][1]
        for word, count in ranked:
            size = int(16 + 105 * np.sqrt(count / largest))
            rotate = bool(rng.random() < 0.12)
            placed = False
            while size >= 12 and not placed:
                font = ImageFont.truetype(font_path, size)
                left, top, right, bottom = font.getbbox(word)
                glyph = Image.new('L', (right-left+8, bottom-top+8), 0)
                ImageDraw.Draw(glyph).text((4-left, 4-top), word, font=font, fill=255)
                if rotate:
                    glyph = glyph.rotate(90, expand=True)
                w, h = glyph.size
                if w < width and h < height:
                    for attempt in range(240):
                        x = int(rng.integers(0, width-w+1))
                        y = int(rng.integers(0, height-h+1))
                        if not occupied[y:y+h, x:x+w].any():
                            color = tuple(int(v*255) for v in colormaps[cmap](rng.uniform(.45, .95))[:3])
                            canvas.paste(color, (x, y, x+w, y+h), glyph)
                            occupied[y:y+h, x:x+w] = True
                            placed = True
                            break
                size -= 8
        ax.imshow(canvas, interpolation='bilinear')
    ax.axis('off')
