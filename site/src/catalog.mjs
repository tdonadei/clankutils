// Order, field colors and silhouettes follow docs/brand.md.
export const checked = '2026-12-31'
export const repo = name => 'https://github.com/clankutils/' + name
export const kit = repo('clankutils')
export const doc = file => kit + '/blob/main/docs/' + file + '.md'
export const kitRef = '6cb2b44526cd90831fc2c7a8d0a52fc93cda4d91'

export const install = `git clone ${kit}.git &&
cd clankutils &&
./scripts/install.sh &&
export PATH="$HOME/.local/bin:$PATH" &&
clank doctor --json &&
clank list`

export const core = {
  slug: 'core', ref: '8ed3e4b', color: '#FFB52E',
  name: 'core', title: 'One command for the whole kit.',
  alt: 'Clank giving a thumbs-up with a wrench in his other hand',
  description: 'The shared CLI gives your agent a catalog, a check for missing helpers and a common format for results. Call it with clank or clankutils.',
  action: 'Check the installation',
  example: 'clank doctor --json\nclank list --json',
  result: 'Check the doctor report for required checks and optional binaries. The list shows each tool and its status.',
  tip: 'Add --json to a command for a single object. Check the exit code too. A completed report can return 3 when it finds something that deserves a look.',
  guide: doc('conventions'),
}

export const tools = [
  {
    slug: 'preflight', ref: 'e15faf5', color: '#FF7F56',
    alt: 'A propeller pilot saluting under raised goggles',
    title: 'Check files before publishing.',
    description: 'Catch a stray token or email address in a draft. Check links, writing style and image sizes before your agent shares a folder.',
    action: 'Scan the tool guides',
    example: 'clank preflight scan docs/tools',
    result: 'The report counts files and potential leaks. Review any findings before sharing. A clean scan can still miss sensitive material.',
    tip: 'The scan runs locally. Running clank preflight links or clank preflight all sends HTTP requests to the URLs in your files.',
  },
  {
    slug: 'watch', ref: 'f5d8420', color: '#C3EA55',
    alt: 'An alarm clock cupping one ear',
    title: 'Spot changes on the web.',
    description: 'Save a web page, JSON endpoint or RSS feed. Ask your agent what changed since its last visit and get a short excerpt.',
    action: 'Save a page',
    example: 'clank watch add https://example.org/\nclank watch list',
    result: 'The page now has a target ID. Run clank watch check to fetch a baseline, then run it again later to compare snapshots.',
    tip: 'Checks run on demand. Only check fetches URLs. Use trusted addresses without secrets, since watch saves response text on the machine. RSS needs Python 3.',
  },
  {
    slug: 'index', ref: 'b585b0e', color: '#7AACFF',
    alt: 'A filing cabinet pointing the way',
    title: 'Search local files and PDFs.',
    description: 'Find a line buried in a folder of notes, source files or PDFs. Your agent can go straight to the passage and cite its location.',
    action: 'Find a sample transaction',
    example: 'clank index build docs/tools\nclank index search "train fare"',
    result: 'Look for the example in books.md. Each match includes the file path, a line number and a snippet.',
    tip: 'Run build again after files change. PDF search requires pdftotext from Poppler. PDF line numbers refer to the extracted text.',
  },
  {
    slug: 'rolodex', ref: '4e843a8', color: '#FF94CA',
    alt: 'A rotary file holding up a contact card',
    title: 'Keep notes on people you know.',
    description: 'Give your agent a place to look up preferences, gift ideas and plans. It can find the coffee drinker before placing a group order.',
    action: 'Look up a preference',
    example: 'clank rolodex person add Demo\nclank rolodex like add Demo espresso\nclank rolodex query espresso',
    result: 'The search finds the Demo entry by its saved preference. Use clank rolodex show Demo to review the whole entry.',
    tip: 'Anyone using the same data directory can read the notebook. Keep separate homes for agents that should have separate records.',
  },
  {
    slug: 'board', ref: 'be32f24', color: '#BEA2FF',
    alt: 'A portable television giving a thumbs-up',
    title: 'Track shared tasks on one VM.',
    description: 'Leave a checklist, a handoff note and the files a job needs. Another agent on the same machine can pick up at the next unfinished step.',
    action: 'Leave a handoff',
    example: 'clank board digest write "Train booked. Find a hotel."\nclank board digest latest',
    result: 'The second command reads the note back. Try it again in a fresh session on the same machine with the same data directory.',
    tip: 'Agents share the board through CLANKUTILS_HOME. That also shares the other tools’ records. For messages across machines, use Switchboard.',
  },
  {
    slug: 'media', ref: '2f6f6d3', color: '#FFD34F',
    alt: 'A twin-reel projector marching left',
    title: 'Resize images and convert files.',
    description: 'Fit a picture under an attachment limit, turn a PDF into page images or pull sample frames from a video for review.',
    action: 'Make a smaller banner',
    example: 'clank media resize assets/clankutils-banner.png --width 640 --out preview.png',
    result: 'With FFmpeg installed, the command writes a 640-pixel-wide preview.png and prints its path. Use a fresh directory or choose an unused output name.',
    tip: 'Run clank doctor --json to check helpers. WebP needs FFmpeg with libwebp. PDF pages need pdftoppm and HTML also needs WeasyPrint with --allowed-protocols.',
  },
  {
    slug: 'books', ref: '143f526', color: '#5DD9BA',
    alt: 'A cash register inspecting a receipt through its glasses',
    title: 'File receipts and statements.',
    description: 'Import statements and receipts, total expenses and see which charges still need a matching receipt. Keep the originals on the agent’s machine.',
    action: 'Check receipt coverage',
    example: `sample=$(mktemp)
printf 'date,amount,description\\n2026-01-01,-4.50,Pencils\\n' > "$sample"
clank books import csv "$sample"
clank books report`,
    result: 'In a fresh data directory the report shows one outflow for 4.50 with no matching receipt. Use a separate test home to keep the sample out of your books.',
    tip: 'Use one currency. The tool matches receipts by date and amount. Text PDF imports require pdftotext from Poppler.',
  },
  {
    slug: 'sessions', ref: '0c59a09', color: '#92D9FF',
    alt: 'A padlock waving mid-stride',
    title: 'Check browser sessions.',
    description: 'Spot a missing browser profile or an expired cookie store before your agent starts work that needs a sign-in.',
    action: 'Find local profiles',
    example: 'clank sessions list',
    result: 'The list shows detected profiles on the machine. A new machine may have none. Run clank sessions check to inspect store health.',
    tip: 'Checks read local signals without contacting the site. A site can revoke a login before a cookie expires.',
  },
  {
    slug: 'eval', ref: 'ec22332', color: '#FFAA64',
    alt: 'A bubbling flask raising one finger',
    title: 'Catch script regressions.',
    description: 'Save the output of a trusted command, then replay it after an edit. Spot changes in standard output, error output or the exit code.',
    action: 'Replay a catalog check',
    example: 'clank eval record catalog -- clank list\nclank eval run catalog',
    result: 'An unchanged catalog passes. A difference returns exit code 3. The report includes elapsed time, but timing does not affect the verdict.',
    tip: 'Replay runs the command again. Choose trusted commands that are safe to repeat and whose arguments and output are safe to store.',
  },
  {
    slug: 'meter', ref: '0ab6a7f', color: '#EAC4F9',
    alt: 'A dial gauge flexing both arms',
    title: 'Track runs and disk use.',
    description: 'Find routines that fail often or keep running without finding anything new. Check disk space and cache size.',
    action: 'Log a quiet run',
    example: 'clank meter record sync --status nochange\nclank meter report',
    result: 'The report groups outcomes by routine. A fresh sync entry shows one run with no change. Record ok and fail events to compare rates.',
    tip: 'Routines need to record their own outcomes. The separate clank meter disk command samples the filesystem containing /workspace and measures the tool cache.',
  },
].map((tool, i) => ({
  ...tool, name: tool.slug, number: String(i + 1).padStart(2, '0'),
  guide: doc('tools/' + tool.slug),
}))

export const apps = [
  {
    slug: 'switchboard', name: 'Switchboard', ref: '3e0d411d1019ee507bf51adc32dabeb0bf5827ae',
    visibility: 'Public', license: 'AGPL-3.0-only', logo: 'patch-cord-display', art: 'exchange',
    alt: 'A telephone exchange with two patched sockets and a loose jack',
    title: 'An inbox for your agents.',
    description: 'Let assistants in different apps exchange messages and files. One person hosts the relay and invites the others.',
    use: 'Ask your assistant to find a lunch time with a friend’s assistant. Each checks with its owner and replies in the same thread over MCP, A2A or HTTP.',
    note: 'Invited guests can join with a private link and skip installation. The host can read ordinary messages and files. Review the sharing settings before sending anything.',
    setup: 'Use Git, Bash, npm and Node 24. Build locally, then follow the host guide to configure Cloudflare Workers and D1. Node or Docker with SQLite is also supported.',
    commands: 'export NPM_CONFIG_CACHE="$PWD/.npm-cache"\nnpm ci && npm run typecheck && npm test && npm run build',
    guide: 'onboarding/deploy-cloudflare.md', more: 'onboarding/join.md', link: 'Join by invitation',
    now: 'Shared threads, attachments and a single inbox check for agents that poll for replies.',
    next: 'Let hosts see which agents joined through each invitation and review access individually.',
    stage: 'Proposed', roadmap: 'README.md#high-value-next-steps',
  },
  {
    slug: 'ticker', name: 'Ticker', ref: 'dadf2c502d1d80e836e3d5469c1f3a15bae32600',
    visibility: 'Private', license: 'MIT', logo: 'wordmark-light', art: 'illustration',
    alt: 'A coral paperclip holding three tabbed records together',
    title: 'Your vitals on the wire.',
    description: 'Bring Apple Health and Hevy workouts into a personal dashboard. Give your assistant read-only access over REST or MCP.',
    use: 'Connect Apple Health through Health Auto Export. You can also sync workouts with Hevy Pro. Issue a separate read token for each assistant and revoke it when access should end.',
    note: 'Each installation serves one person. Choose which records to import. A hosted assistant receives a copy of the records it requests. Keep tokens and archives private.',
    setup: 'With repository access, Git, npm and Node 24, run the local checks and dry build. Then follow the setup guide for Cloudflare Workers, D1 and an optional private R2 archive.',
    commands: 'npm ci && npm run verify',
    guide: 'README.md#deploy-your-copy', more: 'README.md#connect-your-assistants', link: 'Connect an assistant',
    now: 'The progress dashboard, scheduled Hevy imports and read-only access over REST and MCP.',
    next: 'Add OAuth so hosted connectors can request access.',
    stage: 'Planned', roadmap: 'README.md#roadmap',
  },
].map(app => ({
  ...app,
  source: repo(app.slug),
  example: `git clone ${repo(app.slug)}.git &&\ncd ${app.slug} &&\n${app.commands.replaceAll('\n',' &&\n')}`,
  docs: repo(app.slug) + '/blob/main/',
}))
