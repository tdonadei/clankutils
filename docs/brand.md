# clankutils visual identity

**Direction: the local tool shop.** A family of little tin workshop helpers, printed in two inks on strong color fields. Modern editorial type does the explaining; the cartoon does the remembering. No faux antique finish and no gloss.

The project is a local-first toolkit for AI assistants. There are ten planned subtools, not ten shipped products. Never use the visual identity to imply hosted service, availability, integrations, or benchmarks that do not exist.

## Start here

![Clankutils banner: Unix tools for AI assistants](../assets/clankutils-banner.png)

![All ten planned subtool cards, pictured in their signature colors](../assets/brand/tool-sheet.png)

[Vector masters](../assets/brand/) | [Social card](../assets/brand/social.png) | [Square mark](../assets/clankutils-logo.png)

## 1. Root identity

The name is always lowercase `clankutils`; the CLI aliases are `clank` and `clankutils`. Do not capitalize the name or add a mascot name to commands.

| Asset | Master | Export and usage |
| --- | --- | --- |
| Square mark | [mark.svg](../assets/brand/mark.svg) | 512 x 512 vector, 1024 x 1024 PNG at `assets/clankutils-logo.png`. Avatar, favicon source, small icon. |
| Illustrated lockup | [logo.svg](../assets/brand/logo.svg) | 512 x 512 vector. Only at sizes at least 128 px with the small wordmark visible. |
| README hero | [banner.svg](../assets/brand/banner.svg) | 1280 x 640; PNG at `assets/clankutils-banner.png`. Alt text must name the project and purpose. |
| Social card | [social.svg](../assets/brand/social.svg) | 1200 x 630 PNG at `assets/brand/social.png`. Share as a single image, with a descriptive caption. |
| Tool family | [tool-sheet.svg](../assets/brand/tool-sheet.svg) | 1440 x 1605 review sheet with ten complete card masters. |

The icon is Clank's asymmetrical tin head, a bent antenna, two pie-cut eyes and a small ink smile. The original illustrated wordmark is set in DM Sans Bold, lowercase, with closely fitted spacing. Let the face stand alone at small sizes. Never cram the banner text into the icon. Keep the center of the square face clear of borders, badges and status dots. Use the square master at 24 px or larger; test it at 24, 32 and 64 px. Clear space around an unboxed mark should be at least the height of one eye.

### Root palette

| Token | Hex | Use |
| --- | --- | --- |
| Workshop Gold | `#F4A734` | Root field, identity and release cards |
| Lampblack | `#181B18` | All text, ink, strokes, shoes and limbs |
| Bone | `#FFF8E8` | Body, gloves, props, paper-like neutral background (flat only) |

Use Lampblack on every colored field. Bone on Lampblack is the dark alternative for text-only surfaces. Bone on saturated color is not a text combination. The neutral field provides breathing space, not an aged-paper illusion. The root gold is not a universal backing for tool cards.

### Typography

- Display and headings: **DM Sans Bold (700)**. Tight but not touching. No all-caps display titles.
- Descriptions: **DM Sans Regular (400)**. Sentence case, one factual line.
- Commands, catalog numbers and labels: **DM Mono Regular (400)**. Uppercase for small navigation labels; commands literally as typed.
- Web fallbacks: `system-ui, sans-serif` and `ui-monospace, monospace`. Do not load a remote font at runtime just to display a README or utility.
- Masters contain outlined lettering so exports render identically without font downloads. For editing copy, use the named fonts locally, outline again, and preserve an accessible SVG title/description plus meaningful Markdown alt text.

## 2. Clank model

Three flat colors only: field, Lampblack, Bone. The original vector mascot is deliberately constructed with uneven tin contours, a single crooked antenna, minimal rivets, one chest gauge and no decorative metal reflections. The outline is a hand-ink-inspired silhouette, not a rendered metal surface.

- Exactly two black rubber-hose arms, ending in two Bone four-digit gloves (one thumb and three fingers). Two black legs and solid shoes when a full body is shown. Never add extra hands, fingers, limbs or shadow characters.
- Two oval pie-cut eyes, asymmetrical head contour and a simple ink smile. Minimal face details; no large glossy eyes, photorealistic surface, gradients, shadows or highlights.
- Clank, the root mascot, has a head approximately 1.3x body width. Individual tool robots vary in head shape, construction, body proportions and antennas. Main contours use 5-7 units, rubber hoses 16-19 units, details 3-5 units. Preserve visual weight when scaling.
- Gestures are silhouette-first: each tool robot has a distinct posture and two different wrist positions. Props are optional. Never bolt a prop to an open palm: draw a closed grip over the handle, with the handle visible on both sides and finger seams wrapping it. For an open book, overlap both lower corners with closed gloves.
- Keep all props simple, black and Bone. They should read at thumbnail size without any tiny lettering. Props are symbolic, not a representation of a screenshot or a shipped feature.

## 3. Ten-tool family

One card per tool. Each owns its background, ordinal, unmistakable robot silhouette and gesture. The number is a stable catalog ordinal, not a version or completion percentage.

| No. | Tool | Field | Character and gesture | Card line |
| --- | --- | --- | --- | --- |
| 01 | [preflight](../assets/brand/cards/preflight.svg) | Coral `#FF806C` | Tall inspector with check-mark chest, saluting | Check before you ship. |
| 02 | [watch](../assets/brand/cards/watch.svg) | Acid Lime `#B9E357` | Round twin-bell alarm head, listening with a cupped glove | Spot what changed. |
| 03 | [index](../assets/brand/cards/index.svg) | Cornflower `#87B0F4` | Tab-topped filing cabinet, pointing right | Find it on disk. |
| 04 | [taste](../assets/brand/cards/taste.svg) | Guava `#F292BD` | Round teapot head, heart and hands drawn inward | Remember what matters. |
| 05 | [board](../assets/brand/cards/board.svg) | Lilac `#C9B5EC` | Wide monitor and carry handle, one raised fist | Share the work. |
| 06 | [media](../assets/brand/cards/media.svg) | Marigold `#FFAA4D` | Projector with built-in reels and lens, sweeping arm | Make files fit. |
| 07 | [books](../assets/brand/cards/books.svg) | Seafoam `#8DD3B8` | Book-shaped reader, both gloves gripping open book | Read the receipts. |
| 08 | [sessions](../assets/brand/cards/sessions.svg) | Sky `#A7D9E9` | Padlock-shaped head, walking and waving | Check your sessions. |
| 09 | [eval](../assets/brand/cards/eval.svg) | Butter `#F5D96A` | Faceted lab head, discovery gesture with raised finger | Test the routine. |
| 10 | [meter](../assets/brand/cards/meter.svg) | Oat `#D7C9B7` | Broad analog machine, both hands on hips | Measure the routine. |

Every tool card has its own accessible title and description. Never communicate the tool using color alone: the literal tool name and ordinal are mandatory. Lampblack text has computed contrast from 7.08:1 to 12.42:1 against the ten fields; root gold is 8.62:1 and Bone is 16.42:1. Do not assume arbitrary color combinations inherit these ratios.

## 4. Layout and production

### Tool card (640 x 480, 4:3)

- Full-bleed single flat field. No gradients, inset SaaS card inside a card, pills, faux UI badges, drop shadows or texture.
- Left and right inset 28 px. Header at 35 px: CLANKUTILS left, stable number right, rule at 48 px. Header and rule are part of the editorial system, not app chrome.
- Display baseline 118 px, DM Sans Bold 76 px; description baseline 154 px, 24 px regular; technical metadata baseline 185 px, 15 px mono.
- Illustration begins below the text area and emerges from the bottom edge. Keep the face, two gloves and any prop within the right/left safe area. Crop legs or lower torso only, never the face, hand or prop. Each robot silhouette and pose is separate editable geometry.
- At a mobile width, the title remains the first readable item; the header and metadata are secondary. Pair image-only cards with the tool name and factual status in surrounding HTML or Markdown.

### README header (1280 x 640) and social (1200 x 630)

Large lowercase wordmark and plain 2-line product description on the left. Gold title field, two thin horizontal rules. Clank enters from the right with a wrench; reserve the footer for the license and literal help command. Keep the root hero readable at 320 CSS px and never let the mascot obscure the text or footer. Use accurate alt text when the actual descriptive copy is outlined in the SVG.

The social master uses the same geometry adjusted to 1200 x 630. Use it as a launch visual only with copy stating the actual release state. A separate subtool card can accompany an implementation PR when its tests and status justify the claim.

### Review and export

Use SVG as design source, PNG as the stable GitHub/social export. No remote references, embedded scripts, external textures, or fonts loaded at runtime. Export at the exact stated dimensions; do not upscale a raster. Keep the existing root PNG filenames stable for existing links. Example local export:

```sh
inkscape assets/brand/banner.svg --export-filename=assets/clankutils-banner.png
inkscape assets/brand/mark.svg --export-width=1024 --export-filename=assets/clankutils-logo.png
```

Check the entire card family at contact-sheet scale and each new asset at full size. Verify all copy, ordinal, prop count, colors, contrast, viewBox, crop, alt text and file path. No hidden links/scripts. Verify SVG titles/descriptions and the no-em-dash repository check before proposing changes. Brand-only changes must not add build tooling or runtime dependencies.

## 5. Voice

Unix man-page clarity with a little personality in the illustrations.

- State a verb, object and where the data lives.
- Use literal commands in backticks. Do not invent flags or describe a planned tool as implemented.
- Keep headlines short. No hype, fake metrics, badges, anthropomorphic claims about the agent or generic AI marketing language.
- Zero em-dashes (`U+2014`) in docs, source, graphics or social copy. Use a period, colon or parentheses instead.
- Good: `clank doctor` checks Node, SQLite and the state directory.
- Good: `watch` is planned to compare saved snapshots and report changes.
- Avoid: "Unleash seamless agent intelligence."

## 6. Reference and boundaries

Visual reference for assertive color fields and emerging character silhouettes: [Abron Studio, UI Card Animation](https://dribbble.com/shots/27729352-UI-Card-Animation). The Clank vector drawing, wordmark layout, palette and tool card illustrations are original artwork for this proposal, not extracted from that reference. DM Sans and DM Mono are available under the SIL Open Font License from their upstream distributions; the SVG assets contain outlines, not distributed font binaries.

This change is visual only. Do not alter the CLI, install flow, tool status, existing roadmap scope, licensing, hosting or data model to fit the design. Review assets through a pull request; do not push directly to main.
