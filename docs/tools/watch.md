# watch

Compare pages, JSON endpoints, plain text and RSS feeds on demand.

```sh
clank watch add https://example.org/news
clank watch add https://example.org/status --kind json --json
clank watch add https://example.org/feed.xml --kind rss
clank watch list --json
clank watch check
clank watch check --changed-only --json
clank watch remove 1
```

Use HTTP or HTTPS URLs without secrets. Watch stores response text locally
and prints excerpts on changes. Adding the same URL and kind returns the
existing target. The default kind, `auto`, uses the content type and falls
back to the body. Set `--kind html`, `json` or `rss` to override detection.

## Checks

Only `check` fetches URLs. Watch runs up to four requests at a time and lists
results by target ID. Each request has a 10 second timeout and a 5 MiB
(5,242,880 byte) limit after decompression. Responses must be valid UTF-8.

- HTML compares visible text. Watch skips markup, attributes (including
  nonces, CSRF values and generated IDs), comments, scripts, styles and
  hidden elements. It decodes common entities, separates blocks with newlines
  and folds whitespace outside `pre`. Visible numbers and IDs count. Watch
  reads static HTML without running JavaScript or evaluating CSS.
- JSON, `text/plain` and RSS compare original bytes, including whitespace.
  JSON must parse. RSS requires `python3`, an `rss` root and a `channel`
  child. Watch rejects DTDs.

A first success reports `new`. Later checks report `unchanged` or `changed`
by SHA-256 hash. A failed target reports `error` and keeps its last good
snapshot. Other targets still run. `--changed-only` prints `changed` and
`error` results and still records new snapshots.

## Output and exit codes

All commands accept `--json`. Read `data.target` for add, `data.targets` for
list, `data.results` for check and `data.removed` for remove.

| Exit | Meaning |
| --- | --- |
| 0 | All checks succeeded, including changes, or no targets |
| 3 | Partial results. At least one target succeeded and one failed. Read `data.results` with `ok: true` |
| 1 | All targets failed, or a database error prevented the check. Read the top-level error with `ok: false` |
| 2 | Invalid arguments |

Each result includes `id`, `url` and `status`. Successes include `hash`.
Errors include `error.code`, `error.message` and `error.hint`. Codes include
`http`, `fetch_failed`, `timeout`, `too_large`, `invalid_utf8`, `invalid_json`,
`invalid_rss`, `missing_parser` and `concurrent_update`. When all targets fail,
`data.results` still lists every error. Filtering never changes the exit code.

Changed results include a `diff` with zero-based `offset_bytes`, `removed_bytes`
and `added_bytes` between the matching prefix and suffix. HTML offsets refer
to the extracted text. `diff.preview` shows up to three lines per side,
prefixed with `- ` or `+ ` and limited to 160 UTF-8 bytes each. Watch replaces
terminal control characters with spaces in previews.

## State

`$CLANKUTILS_HOME/watch/watch.db` keeps each target's latest snapshot.
Watch converts older HTML snapshots to text on the next successful check,
so markup alone causes no alert. Successful writes commit together. A
database write failure rolls them all back. A concurrent removal or
conflicting update skips that target. Removing a target deletes its snapshot.
