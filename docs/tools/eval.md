# clank eval

Record a local command and check later runs against its saved output.

```bash
clank eval record greeting -- node -e 'console.log("hello")'
clank eval list
clank eval run greeting --json
clank eval run --all
```

Use a name starting with an ASCII letter or digit. The remaining characters can
also include dots, dashes and underscores. Record the same name to replace a
fixture atomically.

Put eval's `--json` flag before `--`. Everything after `--` goes directly to
the executable. For example, `clank eval record sample --json -- ./check --json`
gives each command its own flag. Commands run with closed stdin in the current
directory and inherit the current environment. Use only trusted fixtures and
commands whose arguments and output are safe to store.

A replay passes when stdout and stderr match byte for byte and the exit code
matches, including a recorded nonzero code. Duration measures the child process
and does not affect the comparison. `run --all` checks every name in sorted
order, printing pass or fail and elapsed milliseconds for each.

## Results

- `list --json` returns fixture names in `data.cases`.
- `record` and single-case `run` return `data.name`, `data.ok` and `data.duration_ms`.
- `run --all` returns these fields for each entry in `data.cases`.

Exit `0` means success. A mismatch exits `3` and still returns the completed
report. Check each case's `ok` for its verdict. Usage errors exit `2`. Runtime
errors such as a missing executable, malformed fixture or output over the
16 MiB capture limit stop the run and exit `1`.

Fixtures live in `$CLANKUTILS_HOME/eval/fixtures/<name>.json`. They contain
the argument vector, stdout, stderr, exit code and duration. Both streams use
Base64 if either contains invalid UTF-8. Completed replays write run, case and
timing metadata to `$CLANKUTILS_HOME/eval/eval.db`.
