# sessions

Check local browser stores without contacting a site. Cookie expiry never
proves login. A site can revoke a session before a cookie expires.

```sh
clank sessions list
clank sessions check --profile "Profile 1" --json
clank sessions check
clank sessions doctor --json
```

## Profile directories

Sessions looks for `Default` and `Profile <number>` directories in each root
and in its immediate children that contain a `Default` directory or a
`Local State` file. It finds both `Default` and `Fork-10/Default` even when
they share a cookie store. Discovery skips symlinks, never reads `Local State`
and stops after one level. Use `--profile` to check a directory name across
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
as `root-1`, `root-2`, etc. in input order to keep paths private. Direct profiles
keep the root label. Child directories get numbered suffixes such as `root-1.1`
and `root-1.2` when there are multiple matching children or direct profiles.
A child selected separately keeps its own root label and is checked once.
Missing or symlinked roots never trigger a search of the defaults.

## No profiles found

Sessions can only inspect files on this computer. A managed or private remote
browser may be signed in while its store is unavailable here. An empty result
says nothing about that browser's login. Use `--root` if the user-data
directory is available locally.

With no matches, all three commands include `data.hint` and `data.roots` in
JSON. Each root has a private `browser` label and a `reason`.

| Reason | Meaning |
| --- | --- |
| `missing` | The directory does not exist. |
| `unreadable` | The root is a symlink or non-directory, or discovery could not read it. |
| `no_profiles` | No supported profile directories were found. |
| `no_match` | Profiles exist but none match `--profile`. |

`list` exits 0 for an empty result. `check` and `doctor` exit 3.

## Health reports

`check` looks for `Network/Cookies` first, then `Cookies`. Either file may be a
symlink to a regular file. Automatic discovery limits targets to the browser
root, including its direct and nested profiles. Only roots selected by
`--root` or `CLANKUTILS_SESSIONS_ROOT` allow a target outside that root.
Checks use the target's modification time and SQLite journals. Dangling or
looping links, linked `Network` directories and linked journals are unreadable.

Sessions reads only expiry metadata from SQLite. The sample includes up to 100
rows, starting with upcoming expiries in time order, then session-only cookies
(zero expiry), then expired cookies. `next_expiry` is null when no future expiry
exists. `last_write` is the latest modification time of the profile directory,
Preferences file, selected store or its write-ahead log. Times are UTC.

`check` atomically replaces `$CLANKUTILS_HOME/sessions/last-check.json` with
the report, including on exit 3. Reports omit cookie names, values, domains,
URLs, tokens and absolute paths.

`doctor` counts profiles, readable stores and stale profiles. A store is stale
if missing, unreadable, empty or entirely expired. Readable stores include empty
and expired ones. Both `check` and `doctor` exit 3 for any stale profile or no
matching profiles. Otherwise they exit 0.

Use `--json` with any command. A completed check returns `ok: true` and its
report in `data`, including on exit 3. Runtime errors exit 1 and usage errors
exit 2, both with `ok: false` and an error hint. See `clank sessions --help` for
payload fields.
