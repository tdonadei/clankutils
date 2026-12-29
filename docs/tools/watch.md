# watch

Compare web pages, JSON endpoints and RSS feeds on demand.

```sh
clank watch add https://example.org/news
clank watch add https://example.org/status --kind json --json
clank watch add https://example.org/feed.xml --kind rss
clank watch list --json
clank watch check
clank watch check --changed-only --json
clank watch remove 1
```

Use HTTP or HTTPS URLs without secrets. Adding the same URL and kind returns
the existing target. The default kind, `auto`, uses the content type and falls
back to the body. Set `--kind html`, `json` or `rss` to override detection.

Only `check` fetches URLs. Each request has a 10 second timeout. A response
over 5 MiB (5,242,880 bytes) after decompression stops the check with exit 1
and leaves all snapshots intact. HTML is read as text. JSON must parse.
RSS requires `python3` and an XML document with an `rss` root and a `channel`
child. DTDs are rejected.

The first check reports `new`. Later checks compare SHA-256 hashes of the
UTF-8 text, including whitespace. A changed result includes the zero-based
byte offset and the counts of bytes removed and added between the matching
prefix and suffix. `--changed-only` records new targets but prints only
`changed` results. An unchanged check leaves the snapshot in place.

All commands accept `--json`. Read `data.target` for add, `data.targets` for
list, `data.results` for check and `data.removed` for remove. Run
`clank watch --help` for all fields.

State lives in `$CLANKUTILS_HOME/watch/watch.db`. Each target keeps its latest
snapshot, including the body. Removing a target deletes its snapshot. A fetch
or parse failure exits 1 and leaves all snapshots intact. Invalid arguments
exit 2. Successful checks exit 0 even when content changed.
