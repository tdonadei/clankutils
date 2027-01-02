# meter

Record routine outcomes on this VM. Use a short, non-sensitive name.

```sh
clank meter record sync --status ok
clank meter record sync --status nochange
clank meter record backup --status fail
clank meter report --json
clank meter disk
```

The standalone package also provides `clank-meter`. Add `--json` to any command for the
[standard envelope](../conventions.md#json-envelope).

- `record` appends one event and returns `name`, `status` and UTC `recorded_at`.
  Recording a failure still exits 0 when saved.
- `report` lists all routines by name. Each entry in `data.routines` has a
  `total`, `counts` and `rates` for `ok`, `fail` and `nochange`. Rates are
  fractions of that routine's total, from 0 to 1. Text output shows percentages.
- `disk` saves a fresh sample with UTC `recorded_at`. `data.workspace` reports
  `path`, `total_bytes`, `used_bytes` and `available_bytes` for the filesystem
  containing `/workspace`. `data.cache` reports `path` and `size_bytes` for
  regular files under `$CLANKUTILS_HOME/cache/`, including `media/`. Symlinks
  are skipped. A missing cache counts as zero.

Meter stores events and disk samples in `$CLANKUTILS_HOME/meter/meter.db`.
It reads local filesystem metadata only for disk usage. It exits 1 on I/O
errors, including a missing `/workspace`, and 2 for invalid arguments.
