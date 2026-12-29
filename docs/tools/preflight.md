# preflight

Check a file or directory before publishing or committing.

```sh
clank preflight scan ./release
clank preflight links notes.md --json
clank preflight lint post.txt
clank preflight images cover.png
clank preflight all ./release --json
```

Directory checks recurse through regular files. They skip symlinks, `.git`,
`node_modules`, `dist`, `build`, `coverage`, `out`, `target`, `.next` and `.nuxt` directories.
Local `.gitignore` rules apply from the repository root, or from the input
directory outside a repository. Nested rules and `!` exceptions use Node glob
matching. Git's index, global excludes and `.git/info/exclude` are not consulted.
Pass an ignored file directly to check it. Text checks read UTF-8 files
without NUL bytes. No report or database is stored.

- `scan` flags possible API keys, tokens, private key headers, email addresses
  and phone numbers. It looks for known prefixes, long high-entropy strings
  and plausible values in assignments and bearer headers. Mentioning a
  bearer token or writing a plain ten-digit integer alone is fine. Formatted
  and international phone numbers still trigger findings. Each rule reports once per
  line without matched text. Review findings manually. Heuristics can miss
  secrets or flag benign values.
- `links` sends up to eight concurrent HTTP(S) GET requests with a five-second
  timeout each. Use it only on trusted inputs. It reports the first response
  without following redirects. HTTP 404 and unchecked links are findings.
  URLs with user information or recognized credentials are skipped and
  redacted. Reports omit queries and fragments.
- `lint` flags U+2014 and trailing spaces or tabs. A filename containing
  `post`, `draft`, `tweet` or `x` as a dot, hyphen or underscore separated
  word marks an X draft, such as `launch.x.md`. The limit is 280 weighted
  characters across the file. CRLF counts as one newline. One final newline
  is ignored.
- `images` checks PNG, JPG, JPEG, GIF and WebP files by extension. Limits are
  5,000 KB (5,000,000 bytes) and 4,096 pixels per side, inclusive.
  Unreadable dimensions are a finding. Only headers and file size are checked.
- `all` runs every check, including network requests.

## X draft length

After NFC normalization, [twitter-text v3](https://github.com/twitter/twitter-text/blob/master/config/v3.json)
gives weight 1 to U+0000 through U+10FF, U+2000 through U+200D, U+2010 through
U+201F and U+2032 through U+2037, inclusive. Other code points weigh 2.
An emoji sequence recognized by Node weighs 2 in total. A draft containing
150 copies of U+6F22 weighs 300 and triggers `x-length`.

Each detected HTTP(S) URL weighs 23, regardless of length. `lint` makes no
requests. Link detection is approximate and requires a scheme.

## Output

Exit `0` means clean. Exit `3` means the checks completed with findings.
An unreachable, timed-out or blocked link has `status: null` and an `unchecked`
finding. Even one unchecked link makes `links` and `all` exit `3`.
Exits `0` and `3` return one `--json` object with `ok: true`, `tool: "preflight"`,
`meta.duration_ms` and `data`. Read `data.findings` to decide whether to publish.

| Data field | Contents |
| --- | --- |
| `command` | Requested check |
| `files` | Count of files checked |
| `findings` | Check, file, optional one-based line, rule and message |
| `links` | File, line, URL and HTTP status, or `null` status if unchecked |

`--help --json` returns `data.usage`. Runtime errors exit `1` and usage errors
exit `2`. Both return `ok: false` with `error.code`, `error.message` and `error.hint`.
