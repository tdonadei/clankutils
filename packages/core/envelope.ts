export type JsonSuccess<T> = {
  ok: true;
  tool: string;
  data: T;
  meta: { duration_ms: number };
};

export type JsonError = {
  code: string;
  message: string;
  hint: string;
};

export type JsonFailure = {
  ok: false;
  error: JsonError;
};

export type JsonEnvelope<T> = JsonSuccess<T> | JsonFailure;

export function success<T>(tool: string, data: T, startedAt: number): JsonSuccess<T> {
  return {
    ok: true,
    tool,
    data,
    meta: { duration_ms: Math.max(0, Date.now() - startedAt) },
  };
}

export function failure(code: string, message: string, hint: string): JsonFailure {
  return {
    ok: false,
    error: { code, message, hint },
  };
}

export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}
