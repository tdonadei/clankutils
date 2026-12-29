import { exitAfterFlush } from '../../packages/core/stdio';

const pad = 'x'.repeat(512 * 1024);
const payload = {
  ok: true,
  tool: 'flush',
  data: { pad },
  meta: { duration_ms: 0 },
};

process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
await exitAfterFlush(0);
