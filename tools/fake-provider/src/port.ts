// Parses FAKE_PROVIDER_PORT. Pure: main.ts reads the env var and passes it in.
export const DEFAULT_PORT = 4010;

export function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`FAKE_PROVIDER_PORT must be a whole number from 1 to 65535, got "${raw}".`);
  }
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error(`FAKE_PROVIDER_PORT must be from 1 to 65535, got "${raw}".`);
  }
  return port;
}
