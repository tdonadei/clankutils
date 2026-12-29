# books

Store statements and receipts on the VM. All five commands accept `--json`.
Use `clank books --help` for payload fields.

```bash
clank books import csv bank.csv
clank books import pdf statement.pdf
clank books import receipt lunch.txt
clank books list --month 2025-02 --limit 10 --json
clank books report --month 2025-02 --json
```

## Input

Use one currency. Supply ISO dates and signed decimal amounts with up to two
fractional digits. Negative amounts are outflows.

Use this UTF-8 CSV header and one transaction per line. Quote fields containing
commas and double any embedded quotes.

```csv
date,amount,description
2025-02-10,250.00,Deposit
2025-02-11,-12.34,"Lunch, cafe"
```

PDF statements need `pdftotext` from Poppler on `PATH`. Each transaction line
must start with a date and end with the amount, as in
`2025-02-12 Train fare -4.50`. Omit running balance columns. Other lines
without a leading date are ignored. Use text PDFs. There is no OCR.

For a receipt such as `lunch.txt`, supply the date and total on separate lines.

```text
2025-02-11
Total: $12.34
```

Books reads the first ISO date and a Total or Grand Total line in UTF-8 text
or a text PDF. Receipt totals may use thousands separators, as in
`$1,234.56` (123456 cents). Books archives binary receipts too. Missing or
invalid fields appear as `null` in `list`.

## Overlapping statements

For CSV and PDF statements, Books compares each row to earlier imports by
date, signed cents and description. For comparison only, Books normalizes
Unicode to NFC, ignores case and treats punctuation and whitespace as word
separators. `Metro grocery, Montreal` matches `Metro grocery Montreal`.
Punctuation-only descriptions keep their punctuation. Stored text stays
unchanged.

Each earlier row matches at most one incoming row per import. If two matching
charges are on file and a new statement contains three, Books skips two and
adds one.

Books warns on stderr when it skips matches. With `--json`, `transactions`
counts new rows, `skipped` counts overlapping rows skipped on this import,
and `warning` contains the message or `null`. To keep all rows for distinct
charges that happen to match, pass `--allow-overlap` on the first import.

```bash
clank books import pdf separate-statement.pdf --allow-overlap --json
```

Books archives each source even if all its rows overlap. Importing identical
bytes again with the same kind returns `duplicate: true` and adds no rows,
even with a new filename or `--allow-overlap`. A different kind for those
bytes is an error.

## List, report and storage

`list` returns all transactions and receipts by default, oldest first.
`--month YYYY-MM` filters both lists and excludes undated receipts.
`--limit N` takes the first N rows of each list after filtering. Use a
positive integer. These options leave stored data and report totals intact.

Omit `--month` for all months. Inflow and outflow totals are positive magnitudes.
JSON amounts are integer cents. Receipt coverage counts outflows with a receipt
for the exact date and amount. Each receipt covers at most one outflow.
The report includes the matched count, total outflow count and covered cents.
An undated receipt cannot cover an outflow.

Books uses one default account in `$CLANKUTILS_HOME/books/books.db`.
The original bytes are saved under `$CLANKUTILS_HOME/books/sources/<sha256>`.
