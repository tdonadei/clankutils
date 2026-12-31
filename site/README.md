# clankutils.com

A static catalog and field guide. Node 24 builds 17 pages and a 404 without network calls or runtime dependencies. The browser loads only local files. Navigation, documentation and command text work without JavaScript. Search, the list view, the mobile menu toggle and copy buttons are enhancements.

## Preview locally

From the repository root with Node 24 and npm installed, run

```sh
cd site
npm ci
npm run build
npm test
npm run preview
```

Visit <http://127.0.0.1:4173/>. Set `PORT` for another loopback port. Rebuild after editing. The preview server uses the response headers from `vercel.json`. It serves generated paths with a trailing slash and returns the custom 404 for other paths.

## Check the experience

From `site/`, run `npm run test:browser` after building. The runner starts and closes its own loopback server. It uses Chromium at `/usr/bin/chromium`. Set `CHROMIUM` to another Chromium executable if needed. Set `CAPTURES=captures` to save full-page 2× screenshots of the catalog, board, the two apps, installation and the roadmap. Keep review captures private.

| Command | Coverage |
| --- | --- |
| `npm test` | HTML counts, links, fragments, product status, source destinations, example text and SVG restrictions |
| `npm run test:browser` | Every page at 320, 390, 561, 768, 961 and 1440 px, plus axe WCAG A/AA rules at 390 and 1440 px. Also checks keyboard navigation, motion preference, filtering, copy, 404 and basic use without JavaScript. |
| `npm ci && npm run verify` from the **repository root** | Existing CLI typecheck, Vitest and build. Site tests use separate filenames and dependencies. |

Axe covers machine-checkable rules. Also review focus order, zoom, text wrapping and typography manually. The tests stay offline after installation. They check GitHub destinations against the expected organization and repository names. Reconfirm private access and upstream files separately when updating the catalog.

## Maintain the catalog

See [design and plan](PLAN.md). Edit trusted editorial content in [src/catalog.mjs](src/catalog.mjs), then rebuild. Keep `checked` and each `ref` aligned with the same review. Tool order, link destinations, commands, colors and app milestones live there. [src/build.mjs](src/build.mjs) assembles pages, shared setup instructions and the local roadmap. Publishable assets live in `public/`. The build copies them and writes generated HTML and color rules to `dist/`. It needs no files from the parent directory.

### Source review on 2026-12-31 UTC

* [Private umbrella at 6cb2b44](https://github.com/clankutils/clankutils/tree/6cb2b44526cd90831fc2c7a8d0a52fc93cda4d91) · MIT. Checked README, installer, package manifest, docs/conventions.md, docs/tools, docs/roadmap.md, docs/brand.md and [verify](https://github.com/clankutils/clankutils/actions/runs/52630424525). Tested local setup and examples in isolated state. All ten tools report available. The installer’s `--only` controls links. Use the current organization clone URL even where older instructions still show the former owner.
* The ten split tool repositories and core are private source snapshots. Their entry points matched the corresponding umbrella modules. They had no independent root manifests or license files at review. The MIT label on local product pages refers to the kit. Public npm lookups returned 404 for the umbrella and all eleven scoped names. The planned `@clankutils/core` package comes from the project brief. Verify a public release and its commands before changing the install path.
* [Public Switchboard at 3e0d411](https://github.com/clankutils/switchboard/tree/3e0d411d1019ee507bf51adc32dabeb0bf5827ae) · AGPL-3.0-only. Checked README proposals, onboarding guides, docs/brand.md and [CI](https://github.com/clankutils/switchboard/actions/runs/53036523368). Workers and D1 or Node with SQLite. A proposal has no promised release date.
* [Private Ticker at dadf2c5](https://github.com/clankutils/ticker/tree/dadf2c502d1d80e836e3d5469c1f3a15bae32600) · MIT. Checked README setup and roadmap, package scripts, assets/brand/README.md and [verify](https://github.com/clankutils/ticker/actions/runs/53041333611). Workers and D1 with optional R2. OAuth is planned. Local checks for both apps used synthetic fixtures. No deployment status is implied.

Before publication, recheck all 14 repository visibilities and heads, compare docs with the actual installer and `clank list --json`, check registry visibility and retest examples. Update private-link labels as access changes. Keep real personal records, credentials and dashboard screenshots out of this site.

### Art and notices

* The kit’s mark comes from assets/brand/mark.svg. The header signature uses the emblem and wordmark groups in tool-sheet.svg. Clank comes from readme.svg. The ten illustrations retain the ground and figure groups in the card masters. Only framing and accessible titles change. The fields and live text are HTML and CSS. See [kit license](public/art/LICENSE.txt).
* The original Signal display and exchange SVGs from Switchboard’s src/signal directory are bundled unmodified under [their own license](public/art/switchboard/LICENSE.txt). Keep the editable SVGs and upstream source link together. The names and marks carry no separate grant here.
* Ticker’s wordmark and illustration come unchanged from assets/brand with [their MIT notice](public/art/ticker/LICENSE.txt). Use the full illustration on Rose at 150 px or wider.
* Three WOFF2 files come from Switchboard’s src/signal/fonts. Zilla Slab Bold comes from Ticker’s assets/brand/fonts/zillaslab. Keep the [four OFL notices](public/fonts/licenses/) with the fonts. License wording is unchanged. The site links these notices from /docs/#credits.

## Future Vercel import

After separate deployment approval, import the GitHub repository `clankutils/clankutils` into the intended account. Set **Root Directory** to **site**, choose **Other**, and use Node 24. Check the settings against [Vercel’s build configuration](https://vercel.com/docs/builds/configure-a-build) and [vercel.json](vercel.json).

| Setting | Value |
| --- | --- |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variables | None |

Disable access to files outside the root for the build. Check deployment protection and Git preview behavior before enabling a deployment. The production domain and DNS are separate decisions. This project has no hosted APIs, analytics, external fonts or deployment hooks.
