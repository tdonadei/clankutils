# books

Store statements and receipts on the VM. All five commands accept `--json`.
Use `clank books --help` for payload fields.

```bash
clank books import csv bank.csv
clank books import pdf statement.pdf
clank books import receipt lunch.txt
clank books list --json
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
or a text PDF. It archives binary receipts too. Missing fields appear as
`null` in `list`.

## Report and storage

Omit `--month` for all months. Inflow and outflow totals are positive magnitudes.
JSON amounts are integer cents. Receipt coverage counts outflows with a receipt
for the exact date and amount. Each receipt covers at most one outflow.
The report includes the matched count, total outflow count and covered cents.
An undated receipt cannot cover an outflow.

Books uses one default account in `$CLANKUTILS_HOME/books/books.db`.
The original bytes are saved under `$CLANKUTILS_HOME/books/sources/<sha256>`.
An identical file, even under another name, adds no rows. Different files
are independent, so avoid importing overlapping statements.
