# clankutils visual identity

![clankutils, Unix tools for AI assistants. Clank strides forward with a wrench and gives a thumbs-up.](../assets/clankutils-banner.png)

`clankutils` is a local-first Unix toolkit for AI assistants. The CLI ships a guide and a catalog of ten optional tools. The [roadmap](roadmap.md) records their original scope. The **AVAILABLE** labels in the original artwork date from the monorepo. Each tool now has its own npm release schedule.

![Ten tools in catalog order. The top row shows preflight, watch, index, rolodex and board. The bottom row shows media, books, sessions, eval and meter.](../assets/brand/tool-sheet.png)

## The workshop

Clank is the mechanic. Look for the tilted head, vented ears, ball antenna and little pressure gauge. The other machines have jobs of their own. An alarm clock listens for changes. A cash register peers over its glasses at the accounts. The machine itself tells the story, even without a handheld prop.

Keep `clankutils`, `clank` and every tool name lowercase. Use the short alias only where it works as a command. Clank's name belongs in illustration notes.

| Use | Editable SVG | PNG |
| --- | --- | --- |
| Avatar, 24 px and up | [Square mark](../assets/brand/mark.svg), 512 × 512 | [1024 × 1024](../assets/clankutils-logo.png) |
| Face with wordmark, 128 px and up | [Lockup](../assets/brand/logo.svg), 512 × 512 | |
| README | [Banner](../assets/brand/banner.svg) | [1280 × 640](../assets/clankutils-banner.png) |
| Link preview | [Social card](../assets/brand/social.svg) | [1200 × 630](../assets/brand/social.png) |
| Catalog | [Ten-card sheet](../assets/brand/tool-sheet.svg) | [3360 × 1872](../assets/brand/tool-sheet.png) |

Use the face alone at small sizes. The square mark drops the corner rivets. Leave at least one eye's height around an unboxed face. The banner and social card share the full figure, the two-line purpose and the literal help command. Keep the wrist, wrench and shoes inside the frame.

### README artwork

The [wide banner](../assets/brand/readme.svg) pairs the original wordmark and full figure at 1600 × 368. In dark mode the wordmark switches to Bone on Lampblack. At 480 px and below the README uses the original two-line banner. The [license and Node badges](../assets/brand/badges/) use outlined DM Mono Medium. GitHub Actions supplies the live status of the `verify` workflow on `main`.

The tour uses the card masters directly. Its [overview](../assets/brand/tool-sheet.webp) is a 1600 px export of the ten-card sheet. After updating the sheet PNG, regenerate the WebP with ImageMagick.

```sh
magick assets/brand/tool-sheet.png -resize 1600x -strip -define webp:method=6 -quality 92 assets/brand/tool-sheet.webp
```

### Drawing

- Work in two inks on a flat field. Use **Lampblack** `#171614` for type, outlines and solid rubber limbs. Use **Bone** `#FFFAED` for enamel, gloves, shoes and paper. The field shows through selected accents like Clank's dial. Reserve **Workshop Gold** `#FFB52E` for the root identity.
- Give each machine its own silhouette and line of action. Tilt the eyes, follow the gesture with the gaze and vary the mouth. Preserve the triangular cut in each pupil and a clear gap above the nose.
- Draw two flexible arms and two cuffed gloves. Each glove has a thumb and three fingers. In a grip, the thumb folds across the handle and the curled fingers wrap around it. Show the shaft above and below the glove.
- Ground at least one shoe on the flat ink oval. Keep the whole pose visible, including the free hand, soles and aerials. Use tapered lines for seams and solid wedges for sound or motion. Skip gradients, cast lighting and simulated paper grain.

### Lettering

Use **Lilita One** for the name and tool titles, **DM Sans** for descriptive copy and **DM Mono Medium** for catalog numbers, status and commands. Use sentence case for descriptions. Set commands exactly as typed. For live text, fall back to system sans and monospace.

The SVGs contain outlines. To change a line, set it locally, outline it and align the first visible stroke to the grid. Update its `aria-label`, the SVG title and description, and the equivalent text in this guide. Keep the copy concrete. Use `clank catalog --json` to check names and order. Keep release status out of new artwork. Avoid em dashes, invented flags, performance claims and service promises.

## The ten machines

The number gives the catalog position. Each card carries the word **AVAILABLE**. Lampblack contrast ranges from 7.25:1 to 13.11:1 on the ten fields. It measures 10.25:1 on Workshop Gold and 17.35:1 on Bone.

| No. | Card master | Field | Character | Card line |
| --- | --- | --- | --- | --- |
| 01 | [preflight](../assets/brand/cards/preflight.svg) | Coral `#FF7F56` | Propeller pilot saluting under raised goggles | Check files before publishing. |
| 02 | [watch](../assets/brand/cards/watch.svg) | Lime `#C3EA55` | Startled alarm clock cupping one ear | Spot changes on the web. |
| 03 | [index](../assets/brand/cards/index.svg) | Cornflower `#7AACFF` | Filing cabinet with a fan of folders, pointing right | Search local files and PDFs. |
| 04 | [rolodex](../assets/brand/cards/rolodex.svg) | Rose `#FF94CA` | Tabbed rotary address file holding up a contact card and turning the dial | Keep notes on people you know. |
| 05 | [board](../assets/brand/cards/board.svg) | Violet `#BEA2FF` | Portable television giving a thumbs-up | Track shared tasks on one VM. |
| 06 | [media](../assets/brand/cards/media.svg) | Sunflower `#FFD34F` | Twin-reel projector marching left | Resize images and convert files. |
| 07 | [books](../assets/brand/cards/books.svg) | Mint `#5DD9BA` | Spectacled cash register pondering a receipt | File receipts and statements. |
| 08 | [sessions](../assets/brand/cards/sessions.svg) | Sky `#92D9FF` | Padlock waving mid-stride | Check browser sessions. |
| 09 | [eval](../assets/brand/cards/eval.svg) | Apricot `#FFAA64` | Bubbling flask raising one finger | Catch script regressions. |
| 10 | [meter](../assets/brand/cards/meter.svg) | Orchid `#EAC4F9` | Dial gauge flexing both arms | Track runs and disk use. |

## Card grid

Work at **640 × 800** with a full-bleed field. All coordinates below are in SVG units from the upper left.

| Element | Horizontal alignment | Baseline or bounds |
| --- | --- | --- |
| Tool name | Left ink edge 44 | Baseline 116, Lilita One 108, tracking −0.012 em |
| Number and status | Right ink edge 596 | Baselines 67 and 98, DM Mono 24 |
| Description | Left ink edge 44 | Baseline 183, DM Sans 34, weight 540, optical size 21 |
| Character | Center the painted area on 320 | Top 248, planted sole at 744 |
| Ground | Center 320, horizontal radius 199 | Center 739, vertical radius 10 |

Leave 44 units clear on each side. A pointing hand pushes the outline of `index` to the right. Center the mass of the cabinet and its limbs together. For a broad machine like `books`, keep the overall span slightly narrower so the face and body carry similar weight to the rest of the cast.

The sheet uses five columns and two rows. Card origins are x = 48, 704, 1360, 2016, 2672 and y = 192, 1008. Gutters are 16 units. The side and bottom margins are 48 units. Each named group on the sheet contains the corresponding card artwork at 1:1. To revise a card, copy its visible elements into that group, retain the sheet translation and update both descriptions.

## Production

Keep the paths, groups and flat fills editable. No scripts, linked assets, embedded rasters or runtime fonts. Export from the repository root with Inkscape.

```sh
inkscape assets/brand/mark.svg --export-width=1024 --export-filename=assets/clankutils-logo.png
inkscape assets/brand/banner.svg --export-filename=assets/clankutils-banner.png
inkscape assets/brand/social.svg --export-filename=assets/brand/social.png
inkscape assets/brand/tool-sheet.svg --export-filename=assets/brand/tool-sheet.png
```

Review each standalone card against its position on the sheet. Inspect the whole sheet at README width, the banner at 320 px and at double size, and the mark at 24, 32 and 64 px. Include meaningful alt text wherever the images appear.

[Abron Studio's UI Card Animation](https://dribbble.com/shots/27729352-UI-Card-Animation) informed the scale of the characters, compact copy and saturated fields. The workshop illustrations are original to this project. The tool designs began as generated ink studies, then were converted to editable vector shapes and refined individually. The root mechanic uses a separate set of drawn paths. The typefaces are available under the SIL Open Font License. No font files are bundled.
