# board

Share a checklist, digests and files on one VM. Set the same
`CLANKUTILS_HOME` for each assistant. Use `clank install board`, then `clank board`. The standalone package also provides `clank-board`.

```sh
clank board checklist add "Review the report"
clank board checklist list
clank board checklist check 1
clank board digest write "Report reviewed"
clank board digest latest --json
clank board put report ./report.txt
clank board get report
clank board status --json
```

Use the ID from `add` or `list`. Checking an item twice leaves it checked.
`status` counts open items and artifact keys and shows the last digest time.
Before the first write, `digest latest` returns a null digest in JSON.
Add `--json` to any command. See `clank board --help` for the payloads.

Put options before `--` to pass a title or digest that starts with a dash.

```sh
clank board checklist add --json -- "- Review the report"
clank board digest write -- "- Report reviewed"
```

`put` copies a regular file into `$CLANKUTILS_HOME/board/artifacts/`.
`get` prints the stored path and SHA-256 hash, separated by a tab. Treat
stored files as read-only. Reusing a key updates its path and hash. Older
copies remain available to readers with the previous path.

State lives in `$CLANKUTILS_HOME/board/board.db` (SQLite WAL, 5 s busy timeout).
