export type CatalogTool = {
  name: string;
  package: string;
  summary: string;
  useWhen: string;
  skipWhen: string;
  examples: string[];
  data: string;
  privacy: string;
  helpers: string[];
};

export const catalog: CatalogTool[] = [
  {
    name: 'preflight',
    summary: 'Check files for possible secrets, personal data, broken links, text issues and oversized images.',
    useWhen: 'You review drafts or directories before publishing or committing.',
    skipWhen: 'Existing checks cover the same risks. A clean scan cannot rule out secrets.',
    examples: ['clank preflight scan ./release', 'clank preflight lint post.txt', 'clank preflight images cover.png'],
    data: 'Prints findings without saving a report or database.',
    privacy: 'Reports can reveal paths. The "links" and "all" checks send HTTP(S) requests. Use only trusted inputs.',
    helpers: [],
  },
  {
    name: 'watch',
    summary: 'Compare web pages, JSON, text and RSS feeds with their last successful snapshots.',
    useWhen: 'You check the same URLs repeatedly. Only RSS checks require python3.',
    skipWhen: 'You need a scheduler or a browser that runs JavaScript.',
    examples: [
      'clank watch add https://example.org/news',
      'clank watch list --json',
      'clank watch check --changed-only --json',
    ],
    data: 'URLs, hashes and latest snapshots in $CLANKUTILS_HOME/watch/watch.db.',
    privacy: 'Only "check" fetches URLs. Keep secrets out of URLs and responses. Diffs include excerpts.',
    helpers: ['python3'],
  },
  {
    name: 'index',
    summary: 'Search local text, Markdown, source and PDFs with ranked snippets and line numbers.',
    useWhen: 'You repeatedly search a workspace. PDF extraction needs pdftotext from Poppler.',
    skipWhen: 'A one-off search is enough or you cannot retain copies of the text.',
    examples: ['clank index build ./workspace', 'clank index status', 'clank index search "release notes" --limit 5 --json'],
    data: 'File paths and full document text in $CLANKUTILS_HOME/index/index.db.',
    privacy: 'Index only directories approved for everyone with access to this database.',
    helpers: ['pdftotext'],
  },
  {
    name: 'rolodex',
    summary: 'Keep a searchable notebook of preferences, dietary rules, sizes, gifts and trips.',
    useWhen: 'The user wants to remember details about people across tasks.',
    skipWhen: 'The details are needed only once or the user wants no personal records.',
    examples: [
      'clank rolodex person add "Ada Stone"',
      'clank rolodex like add "Ada Stone" cocoa',
      'clank rolodex show "Ada Stone" --json',
    ],
    data: 'Names and notebook entries in $CLANKUTILS_HOME/rolodex/rolodex.db.',
    privacy: 'Sensitive personal information about others. Confirm what to retain and who can read it.',
    helpers: [],
  },
  {
    name: 'board',
    summary: 'Share a checklist, handoff notes and files on one VM.',
    useWhen: 'Agents sharing the same data directory need to coordinate work.',
    skipWhen: 'You already track tasks elsewhere or need to coordinate across machines.',
    examples: [
      'clank board status --json',
      'clank board checklist add "Review the report"',
      'clank board checklist list',
    ],
    data: 'Tasks, digests and file metadata in $CLANKUTILS_HOME/board/board.db, ' +
      'file copies in $CLANKUTILS_HOME/board/artifacts/.',
    privacy: 'Share only approved notes and files. Replacing a file key leaves earlier copies on disk.',
    helpers: [],
  },
  {
    name: 'media',
    summary: 'Resize images, encode WebP, make contact sheets, sample video frames and render PDF or HTML to PNG.',
    useWhen: 'You need local conversions. Images and video need ffmpeg (libwebp for WebP). PDF and HTML need ' +
      'pdftoppm from Poppler. HTML also needs weasyprint with --allowed-protocols.',
    skipWhen: 'Files already meet the target format and size or the required helper is unavailable.',
    examples: [
      'clank media webp poster.png --target-kb 200 --out small.webp --json',
      'clank media pdf-png brief.pdf --out pages',
      'clank media keyframes clip.mp4 --count 8 --out frames',
    ],
    data: 'Outputs beside the first input or at --out. Temporary files under $CLANKUTILS_HOME/cache/media/ are removed.',
    privacy: 'Outputs can reveal input content. Use trusted HTML templates because they can reference local files.',
    helpers: ['ffmpeg', 'pdftoppm', 'weasyprint'],
  },
  {
    name: 'books',
    summary: 'Import bank statements and receipts, report cash flow and match receipts to outflows.',
    useWhen: 'You reconcile one currency from CSV or text PDFs. PDFs require pdftotext from Poppler.',
    skipWhen: 'You need OCR, multiple currencies or cannot retain the originals.',
    examples: [
      'clank books import csv bank.csv',
      'clank books import receipt lunch.txt',
      'clank books report --month 2025-02 --json',
    ],
    data: 'Transactions and receipt metadata in $CLANKUTILS_HOME/books/books.db, ' +
      'originals in $CLANKUTILS_HOME/books/sources/.',
    privacy: 'Sensitive financial data. Ask before importing any file and restrict access to the entire archive.',
    helpers: ['pdftotext'],
  },
  {
    name: 'sessions',
    summary: 'Inspect local Chrome and Chromium profiles for missing stores and expired cookies without contacting sites.',
    useWhen: 'You need a local profile health check. Use --root to override CLANKUTILS_SESSIONS_ROOT and browser defaults.',
    skipWhen: 'The browser runs elsewhere or you need proof of login. Expiry alone cannot establish that.',
    examples: [
      'clank sessions list',
      'clank sessions doctor --json',
      'clank sessions check --profile "Profile 1" --json',
    ],
    data: 'Each check replaces $CLANKUTILS_HOME/sessions/last-check.json with profile, timestamp and expiry metadata.',
    privacy: 'Ask before inspecting browser stores. Reports omit cookie names, values, domains, URLs, tokens and paths.',
    helpers: [],
  },
  {
    name: 'eval',
    summary: 'Record and replay a local command to compare stdout, stderr and exit code exactly.',
    useWhen: 'You need regression checks for a trusted, repeatable command.',
    skipWhen: 'The output varies or contains secrets, or running the command again would be unsafe.',
    examples: [
      `clank eval record greeting -- node -e 'console.log("hello")'`,
      'clank eval list',
      'clank eval run greeting --json',
    ],
    data: 'Commands, outputs, exit codes and timings in $CLANKUTILS_HOME/eval/fixtures/<name>.json, ' +
      'replay history in $CLANKUTILS_HOME/eval/eval.db.',
    privacy: 'Keep secrets out of arguments and output. Only replay trusted fixtures. Commands inherit your environment.',
    helpers: [],
  },
  {
    name: 'meter',
    summary: 'Record routine outcomes, report success, failure and no-change rates, and sample disk usage.',
    useWhen: 'You want to track repeated jobs or measure /workspace filesystem and cache usage.',
    skipWhen: 'You already log these outcomes or only need a one-time disk reading.',
    examples: ['clank meter record sync --status ok', 'clank meter report --json', 'clank meter disk'],
    data: 'Routine names, outcomes, timestamps and disk samples in $CLANKUTILS_HOME/meter/meter.db.',
    privacy: 'Use non-sensitive names. Disk samples read filesystem metadata for /workspace and $CLANKUTILS_HOME/cache/.',
    helpers: [],
  },
].map(tool => ({ ...tool, package: `@clankutils/${tool.name}` }));
