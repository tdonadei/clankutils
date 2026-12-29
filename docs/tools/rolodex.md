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

## Search

`query` matches literal substrings in any field, ignoring case. It returns
one full notebook per person in name order. Add `--fuzzy` to see only each
person's best match. Use `--limit <n>` in either mode to cap the number of
people after sorting. Supply a positive integer. Omit it for all matches.

Both modes compare Unicode text in NFC and retain accents. Results show the
original spelling. Edits and deletions still require the exact stored text.

```sh
clank rolodex person add Fixture
clank rolodex like add Fixture "medium roast espresso"
clank rolodex gift add Fixture "ceramic coffee mug"
clank rolodex query espresso --limit 1
clank rolodex query espressso --fuzzy --limit 3 --json
clank rolodex query coffeemug --fuzzy
```

| Score | Type | Match |
| --- | --- | --- |
| 3 | `exact` | Literal substring, ignoring case |
| 2 | `token` | Adjacent whole words, ignoring spaces and hyphens. `coffeemug` finds `coffee mug`. |
| 1 | `typo` | One insertion, deletion or substitution in one word. `espressso` finds `espresso`. |

Both spellings of an edited word need at least five letters. Keep the other
words in order within one entry. Search does not expand synonyms.

Highest score wins. Within a notebook, break ties by field, then value.
Between people, break ties by name. Use `show` to read the full notebook.

## JSON

Every command accepts `--json`. Read the result from `data` on success.

- `person list` returns `people`, an array of objects with a `name`.
- `show` returns `person` with `name`, string arrays `likes`, `dislikes`, `rules`
  and `trips`, and arrays `sizes` and `gifts` of `{ item, size }` objects.
  A gift without a recorded size has `size: null`.
- `query` returns `people`, one full notebook per matching person.
- `query --fuzzy` returns `people` with `{ name, field, value, type, score }`
  for each match. `value` holds the original text. `field` is `name`, `likes`,
  `dislikes`, `rules`, `sizes.item`, `sizes.size`, `gifts.item`, `gifts.size` or `trips`.

Unranked results sort by name or text. Empty arrays are `[]`.
Run `clank rolodex --help` for all commands and payloads.
