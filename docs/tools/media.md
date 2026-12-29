# media

Transform local files. Print one absolute output path per line.

```sh
clank media webp poster.png --target-kb 200 --out small.webp --json
clank media resize poster.png --width 640 --height 360
clank media pdf-png brief.pdf --out pages
clank media sheet one.png two.jpg three.png --out preview.png
clank media keyframes clip.mp4 --count 8 --out frames
clank media html-png card.html --out card.png
```

Each command accepts `--out` and `--json`. Omit `--out` to write beside the
first input. For an input named `art.ext`, the defaults are

| Command | Output | Helper on PATH |
| --- | --- | --- |
| `webp` | `art.webp` or `art-target.webp` for WebP input | FFmpeg with libwebp |
| `resize` | `art-resized.png` | FFmpeg |
| `pdf-png` | `art-pages/page-1.png`, etc. | Poppler `pdftoppm` |
| `sheet` | `art-sheet.png` | FFmpeg |
| `keyframes` | `art-frames/frame-001.png`, etc. | FFmpeg |
| `html-png` | `art.png` | WeasyPrint with `--allowed-protocols` and `pdftoppm` |

Use positive whole numbers. WebP varies quality at the original dimensions
and checks the encoded byte count (1 KB = 1024 bytes). If the target cannot
be reached, resize first. Resize preserves aspect ratio when height is omitted.
Sheets place images in input order in 256 by 256 pixel cells.

Keyframes samples by frame index, repeating frames for short clips. The
default count is 6. Use a dedicated output directory for frames and PDF
pages. Existing matching files are replaced atomically per file. Other files
remain in place.

PDF pages render at 96 DPI. For HTML, use a trusted static template. WeasyPrint
renders the first page with local file and data URLs only. Set the size in CSS
with `@page { size: 800px 450px; margin: 0 }`. The same inputs, local assets,
fonts and helper versions produce repeatable output. Temporary files live
under `$CLANKUTILS_HOME/cache/media/` and are removed after each run.

With `--json`, read the ordered paths from `data.files` on success (exit 0).
On failure read `error.code`, `error.message` and `error.hint`. Exit 1 means
a missing helper or runtime error, 2 means bad arguments and 3 means the
WebP size target was unreachable.
