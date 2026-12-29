# preflight

Check a file or directory before publishing or committing.

```sh
clank preflight scan ./release
clank preflight links notes.md --json
clank preflight lint post.txt
clank preflight images cover.png
clank preflight all ./release --json
```

Directory checks recurse through regular files, skipping symlinks, `.git` and
`node_modules`. Text checks read UTF-8 files without NUL bytes. No report or
database is stored.

- `scan` flags possible API keys, tokens, private key headers, email addresses
  and phone numbers. It reports each matching rule once per line and omits
  matched text. Review the findings manually. Patterns can miss secrets.
- `links` sends up to eight concurrent HTTP(S) GET requests with a five-second
  timeout each. Use it only on trusted inputs. It reports the first response
  without following redirects. HTTP 404 and unchecked links are findings.
  URLs with user information or recognized credentials are skipped and
  redacted. Reports omit queries and fragments.
- `lint` flags U+2014 and trailing spaces or tabs. A filename containing
  `post`, `draft`, `tweet` or `x` as a dot, hyphen or underscore separated
  word marks an X draft, such as `launch.x.md`. The limit is 280 Unicode
  code points across the file. CRLF counts as one newline. One final
  newline is ignored.
- `images` checks PNG, JPG, JPEG, GIF and WebP files by extension. Limits are
  5,000 KB (5,000,000 bytes) and 4,096 pixels per side, inclusive.
  Unreadable dimensions are a finding. Only headers and file size are checked.
- `all` runs every check, including network requests.

## Output

Exit `0` means clean. Exit `3` means the checks completed with findings.
Both return a single `--json` object with `ok: true`, `tool: "preflight"`,
`meta.duration_ms` and `data`. Read `data.findings` to decide whether to publish.

| Data field | Contents |
| --- | --- |
| `command` | Requested check |
| `files` | Count of files checked |
| `findings` | Check, file, optional one-based line, rule and message |
| `links` | File, line, URL and HTTP status, or `null` status if unchecked |

`--help --json` returns `data.usage`. Runtime errors exit `1` and usage errors
exit `2`. Both return `ok: false` with `error.code`, `error.message` and `error.hint`.
