import sys
from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'node_modules' / '@fontsource'
TARGET = ROOT / 'src' / 'assets' / 'fonts'
FACES = (
    ('DM Sans', 'dm-sans', (400, 500, 600)),
    ('Manrope', 'manrope', (300, 400, 600)),
)
LETTERS = (
    *range(0x20, 0x7F),
    0xA0,
    *(ord(letter) for letter in '©«®°±·»¼½¾×ÄÅÉÖÜßáäåçèéëíñóöøúüŠš–‘’“”•…€←↑→↓−™'),
)


def cut(source, target):
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']
    font = subset.load_font(str(source), options)
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=LETTERS)
    cutter.subset(font)
    subset.save_font(font, str(target), options)


def main():
    TARGET.mkdir(parents=True, exist_ok=True)
    rules = []
    for family, name, weights in FACES:
        for weight in weights:
            source = SOURCE / name / 'files' / f'{name}-latin-{weight}-normal.woff2'
            target = TARGET / f'{name}-{weight}.woff2'
            cut(source, target)
            print(target.name, source.stat().st_size, 'to', target.stat().st_size)
            rules.append(
                '@font-face {\n'
                f'  font-family: "{family}";\n'
                '  font-style: normal;\n'
                '  font-display: swap;\n'
                f'  font-weight: {weight};\n'
                f'  src: url("./{target.name}") format("woff2");\n'
                '}\n'
            )
    (TARGET / 'fonts.css').write_text('\n'.join(rules))


if __name__ == '__main__':
    sys.exit(main())
