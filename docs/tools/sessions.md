# sessions

Check local browser stores without contacting a site. Cookie expiry alone cannot
confirm a login.

```sh
clank sessions list
clank sessions check --profile "Profile 1" --json
clank sessions check
clank sessions doctor --json
```

## Profile directories

Each root is a browser user-data directory containing `Default` or
`Profile <number>` directories. Use `--profile` to check a directory name across
all selected roots. Without a filter, `check` inspects every listed profile.

```sh
clank sessions list --root ~/chrome-profile
clank sessions check --root ~/chrome-profile --root "$HOME/other browser" --profile Default --json
CLANKUTILS_SESSIONS_ROOT="$HOME/chrome-profile:$HOME/other browser" clank sessions doctor
```

All three commands use the first applicable rule.

1. Supply one `--root <dir>` per directory to override the environment.
2. Set `CLANKUTILS_SESSIONS_ROOT` to one path or a colon-separated list. Empty
   entries are invalid. Use `--root` for a path containing a literal colon.
3. Otherwise search `~/.config/chromium` and `~/.config/google-chrome`.
   `XDG_CONFIG_HOME` replaces `~/.config` when set.

Leading `~/` expands to the home directory. Relative paths start in the current
directory. Duplicate paths count once. Custom roots appear in the `browser` field
as `root-1`, `root-2`, etc. in input order to keep paths private. Missing or
symlinked roots are skipped without falling back to the defaults.

## Health reports

`check` looks for `Network/Cookies` first, then `Cookies`. It reads only expiry
metadata from SQLite. The sample includes up to 100 rows, starting with upcoming
expiries in time order, then session-only cookies (zero expiry), then expired
cookies. `next_expiry` is null when no future expiry exists. `last_write` is the
latest modification time of the profile directory, Preferences file, selected
store or its write-ahead log. Times are UTC.

`check` atomically replaces `$CLANKUTILS_HOME/sessions/last-check.json` with
the report, including on exit 3. Reports omit cookie names, values, domains,
tokens and absolute paths.

`doctor` counts profiles, readable stores and stale profiles. A store is stale
if missing, unreadable, empty or entirely expired. Readable stores include empty
and expired ones. Both `check` and `doctor` exit 3 for any stale profile or no
matching profiles. Otherwise they exit 0.

Use `--json` with any command. A completed check returns `ok: true` and its
report in `data`, including on exit 3. Runtime errors exit 1 and usage errors
exit 2, both with `ok: false` and an error hint. See `clank sessions --help` for
payload fields.
