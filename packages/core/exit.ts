export const EXIT_OK = 0;
export const EXIT_RUNTIME = 1;
export const EXIT_USAGE = 2;
export const EXIT_CHECK = 3;

export type ExitCode =
  | typeof EXIT_OK
  | typeof EXIT_RUNTIME
  | typeof EXIT_USAGE
  | typeof EXIT_CHECK;
