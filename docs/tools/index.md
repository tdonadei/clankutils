# index

Search local Markdown, source, UTF-8 text and PDFs with SQLite FTS5.

```bash
clank index build ./workspace
clank index search "release notes" --json
clank index status
```

`build [root]` defaults to the current directory. Each build replaces the
documents under that root in one transaction. Deleted files disappear and
other roots stay intact. The scan skips symlinks, `.git`, `node_modules` and
the shared state directory when it encounters them inside the workspace.

Install `pdftotext` (poppler-utils) for PDF search. Missing or failed extraction
reports a skip with a hint. Rebuild after fixing it. PDF line numbers refer
to extracted text.

`search <query>` matches a word or phrase in document text. It returns one
hit per file, best first. Lines start at 1. Lower FTS5 BM25 ranks are better.
`status` counts documents across all indexed roots.

All commands accept `--json`. The success envelope contains these data fields.

| Command | Data |
| --- | --- |
| `build` | `root`, `indexed`, `skipped` entries with `path`, `reason`, `hint` |
| `search` | `hits` with absolute `path`, `line`, `rank`, `snippet` |
| `status` | `documents` |

The local database at `$CLANKUTILS_HOME/index/index.db` stores full document
text. Only index files suitable for everyone sharing that home.
