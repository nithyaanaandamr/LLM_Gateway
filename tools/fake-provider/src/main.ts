// CLI: starts the fake provider. FAKE_PROVIDER_PORT sets the port (default 4010).
import { startFakeProvider } from "./index.ts";
import { parsePort } from "./port.ts";

let port: number;
try {
  port = parsePort(process.env["FAKE_PROVIDER_PORT"]);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
const provider = await startFakeProvider({ port });
console.log(`fake-provider listening on ${provider.url}`);

let shuttingDown = false;
function shutdown(): void {
  if (shuttingDown) return; // ignore repeated signals
  shuttingDown = true;
  provider.close().then(
    () => process.exit(0),
    (error: unknown) => {
      console.error(
        `fake-provider failed to close: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exit(1);
    },
  );
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, shutdown);
