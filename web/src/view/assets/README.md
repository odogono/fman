# Spectrum typeface

`zx-spectrum.ttf` is the redrawn ZX Spectrum Unicode Font from
[jfsebastian/zx-spectrum-unicode-font](https://github.com/jfsebastian/zx-spectrum-unicode-font),
revision `67e9c4d40d8a77ffcecf3c7eef6fde8ba977ce7f`, `build/ZXSpectrum.ttf`.
The upstream public-domain dedication is preserved in `zx-spectrum-LICENSE.txt`.
This asset was obtained from the font project, not extracted from the game tape or ROM.

`spectrum-glyphs.json` is the presentation atlas derived from that font by
`tools/zx/derive-glyphs.py` (fontTools 4.60.1). The checked source TTF SHA-256 is
`9cdd5e1027a84f71b025b3bb5cc1f71176ef3e39414af85854f9df7750812f02`.
The tool samples contour centres on the eight-pixel grid, applies four explicitly
authored corrections (`$`, `@`, `H`, `↑`), and authors the sixteen quadrant blocks
geometrically. It reads no ROM/program/snapshot files. The upstream dedication
also applies to this font-derived atlas; the corrections and block masks are
dedicated to the public domain under the same terms.

Original-ROM PRINT observations validate pixel hashes independently; they are
not the asset source. See [glyph-raster-fidelity.md](../../../../docs/glyph-raster-fidelity.md)
for capture commands, comparisons and coverage limits.

`zx-spectrum.woff2` is the web font served by `web/src/view/style.css`,
subsetted from `zx-spectrum.ttf` to Basic Latin, Latin-1 Supplement, and the
punctuation, arrow, math, block and triangle glyphs used across Modern and
Classic modes (4,392 bytes, down from 94,364 bytes). The upstream `zx-spectrum.ttf`
does not include `☰` (`U+2630`), `◀` (`U+25C0`) or `▶` (`U+25B6`), so
`zx-spectrum.woff2` omits them too; controls render those symbols through system
font fallback as before. The upstream public-domain dedication applies to
`zx-spectrum.woff2` under the same terms. Reproduce it with:

```sh
uv run --with 'fonttools[woff]==4.60.1' pyftsubset web/src/view/assets/zx-spectrum.ttf \
  --unicodes=U+0020-007E,U+00A0-00FF,U+2013-2014,U+2018-2019,U+201C-201D,U+2026,U+2032,U+2190-2193,U+2212,U+2264-2265,U+2580-2593,U+25B2,U+25BA,U+25BC,U+25C4 \
  --flavor=woff2 \
  --output-file=web/src/view/assets/zx-spectrum.woff2
```

`zx-spectrum.ttf` is retained in the repository as the checked upstream source
for `tools/zx/derive-glyphs.py` and the subsetting command above; it is not
bundled into the built web app. Classic-mode visible game glyphs use the bitmap
atlas, while `zx-spectrum.woff2` provides Modern-mode typography and native
input/caret metrics.

# Sprite highlights artwork

`clip-sprites.ts` holds the sprites of Modern mode's sprite highlights
([#146](https://github.com/odogono/fman/issues/146),
[sprite-highlights.md](../../../../docs/sprite-highlights.md#artwork)): the
players' poses, the ball's spin and the status icons, as pixel grids of
characters. The players, the dive and the tired icon began as reference images
made for this project with ChatGPT's image tool (November 2026), prompted for
an original design that copies no existing game. A script fitted each image's
pixel grid and snapped every cell to the sprites' palette; the grids were then
cleaned up by hand, the ball removed from the kicks and the dive, and the ball's
spin drawn by hand. The run's four-frame cycles and the header's three frames were added the same way in November 2026, from strips made with the same tool against the existing sprites as a style reference, converted by a script that fits the art-pixel grid and snaps each cell to the palette, then cleaned up by hand. The celebrating run, the jump for joy, the knee slide and a redrawn header from behind followed the same way in November 2026, the run's faces redrawn by hand. The sliding tackle, the fall and getting up followed the same way, side on only, as the dive is. The cup celebration's captain lifting the cup, the losers' slump and the cup itself followed the same way in November 2026, facing down only; the cup has four colours of its own, three silvers and the ribbon's red. The images themselves are not kept. The grids are dedicated
to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

The advertising boards in `clip-sprites.ts`
([#157](https://github.com/odogono/fman/issues/157)) were drawn to scale as a
pixel grid by a script written for this project. Reference images made with
ChatGPT's image tool set their look but were not converted. The boards' panels
are plain colours and shapes, chosen to look like no flag or brand. The goals
and stands are built in 3D from shapes in code (`ground/`), with no art of their
own. The crowd reuses the players' poses. These grids are also dedicated to the
public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

# Highlights lettering

`clip-font.ts` is the pixel font of the highlights' cards: capitals, figures and a few marks, 5 by 7 art pixels, drawn by hand for this project in November 2026 from mockups made by script. It copies no existing font. The grids are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
