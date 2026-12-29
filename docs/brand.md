# Brand

`clankutils` uses a 1930s rubber-hose mascot on modern bold color-block cards. The look is flat, high contrast, and local-first.

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| Signal Tangerine | `#F3810D` | Primary field, banner ground, mascot cards |
| Deep Ink | `#111318` | Type, outlines, terminal chips |
| Crisp Cream | `#FFFDF7` | Wordmark highlight, card type on dark chips |
| Steel | `#CBD5E1` | Secondary rules and quiet UI chrome |
| Steel muted | `#94A3B8` | Captions and inactive marks |

### Subtool accents

| Accent | Hex | Typical use |
| --- | --- | --- |
| Cobalt | `#2563EB` | `index`, `sessions` |
| Emerald | `#10B981` | `watch`, `meter` |
| Berry | `#E11D48` | `preflight`, `eval` |
| Violet | `#7C3AED` | `taste`, `board`, `books`, `media` |

Use one accent per card. Keep the tangerine field unless the card is a dedicated subtool tile.

## Typography

- Display and UI: `Plus Jakarta Sans`
- Code, CLI, and chips: `JetBrains Mono`

Headlines are short. CLI samples use the mono face. Body copy stays sentence case.

## Mascot and cards

Clank is a riveted tin robot with a spring antenna, white gloves, a chest meter, a wrench, and a thumbs-up.

Rules for cards:

- Anchor Clank at the bottom of the card.
- Give Clank one signature prop for that tool.
- Place him on a bold flat color-block card.
- Keep the ground clean. Vintage parchment, paper grain, and sepia washes stay off the card.
- Leave room for a short label and, when useful, a `$ clankutils --help` chip.

Signature props (one per tool):

| Tool | Prop |
| --- | --- |
| `preflight` | clipboard with a check stamp |
| `watch` | pocket watch |
| `index` | card catalog drawer |
| `taste` | recipe tin |
| `board` | shared chalkboard |
| `media` | film reel |
| `books` | ledger |
| `sessions` | brass key |
| `eval` | stopwatch and fixture card |
| `meter` | analog gauge |

The repo logo is `assets/clankutils-logo.png` (1024x1024). The repo banner is `assets/clankutils-banner.png` (1280x640).

## Voice

Write like a Unix man page that still has a pulse.

- Short sentences.
- Concrete nouns: VM, SQLite, path, exit code.
- Commands in backticks.
- Zero em-dashes (`U+2014`).
- Zero hype. State what the tool does and where the bytes live.

Good: `clank doctor` checks Node, sqlite, and `CLANKUTILS_HOME`.

Skip filler such as "seamless", "robust", and "leverage".
