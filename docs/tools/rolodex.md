# rolodex

Keep a local notebook in `$CLANKUTILS_HOME/rolodex/rolodex.db`.
Use the same home across assistants to share entries.

```sh
clank rolodex person add "Ada Stone"
clank rolodex like add "Ada Stone" cocoa
clank rolodex dislike add "Ada Stone" fennel
clank rolodex rule add "Ada Stone" "no peanuts"
clank rolodex size add "Ada Stone" shoes "EU 41"
clank rolodex gift add "Ada Stone" sweater --size M
clank rolodex trip add "Ada Stone" "Lake Trail"
clank rolodex person list --json
clank rolodex show "Ada Stone" --json
clank rolodex query lake --json
```

Use exact names and entry text. Quote values containing spaces. Adding the
same entry twice keeps one copy. A new preference replaces the opposite one.
`size add` records the latest size per item. A gift keeps its own optional
size. Omitting `--size` on an existing gift preserves its size.

```sh
clank rolodex person update "Ada Stone" Ada
clank rolodex rule update Ada "no peanuts" "no nuts"
clank rolodex gift update Ada sweater cardigan --size S
clank rolodex trip delete Ada "Lake Trail"
```

Use `show` to read entries before editing. Renaming a person keeps their
entries. Deleting a person removes all their entries. A conflicting rename
leaves both records intact.

## JSON

Every command accepts `--json`. Read the result from `data` on success.

- `person list` returns `people`, an array of objects with a `name`.
- `show` returns `person` with `name`, string arrays `likes`, `dislikes`, `rules`
  and `trips`, and arrays `sizes` and `gifts` of `{ item, size }` objects.
  A gift without a recorded size has `size: null`.
- `query` returns `people`, one full notebook per matching person. Search
  matches literal substrings in any field, ignoring case.

People and entries sort by name or text. Empty arrays are `[]`.
Run `clank rolodex --help` for all commands and payloads.
