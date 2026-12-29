# index

Search local Markdown, source, UTF-8 text and PDFs with SQLite FTS5.

```bash
clank index build ./workspace
clank index search "release notes" --limit 5 --json
clank index status
```

`build [root]` defaults to the current directory. Each build replaces the
documents under that root in one transaction. Deleted files disappear and
other roots stay intact. The scan skips symlinks, `.git`, `node_modules` and
the shared state directory when it encounters them inside the workspace.

Install `pdftotext` (poppler-utils) for PDF search. Missing or failed extraction
reports a skip with a hint. If the binary is missing, a build keeps previous
text for PDFs still present and warns that it may be stale. Deleted PDFs
disappear. Rebuild after installing the binary. PDF line numbers refer to
extracted text. `indexed` counts fresh writes. `skipped_count` counts skipped
extractions, including PDFs with retained text.

`search <query> [--limit N]` matches a word or phrase in document text. It
returns one hit per file, up to 20 by default. Use a positive integer for
`N`. An exact filename match (with or without extension) ranks first, then
other paths containing the query, then remaining text hits. Path comparisons
ignore case. Each group uses FTS5 BM25, with ties sorted by path. Lower
combined ranks are better. Lines start at 1.
`status` counts documents across all indexed roots.

All commands accept `--json`. The success envelope contains these data fields.

| Command | Data |
| --- | --- |
| `build` | `root`, `indexed`, `skipped_count`, `skipped` entries with `path`, `reason`, `hint` |
| `search` | `hits` with absolute `path`, `line`, `rank`, `snippet` |
| `status` | `documents` |

The local database at `$CLANKUTILS_HOME/index/index.db` stores full document
text. Only index files suitable for everyone sharing that home.
