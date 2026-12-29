# sessions

Check local browser stores without contacting a site. Cookie expiry alone cannot
confirm a login.

```sh
clank sessions list
clank sessions check --profile "Profile 1" --json
clank sessions check
clank sessions doctor --json
```

`list` finds `Default` and `Profile <number>` directories under
`~/.config/chromium` and `~/.config/google-chrome`. Set `XDG_CONFIG_HOME` to use
a different config root. Select a directory name with `--profile` to check it in
both browsers. Without a filter, `check` inspects every listed profile.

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
