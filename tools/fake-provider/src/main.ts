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

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void provider.close().then(() => process.exit(0)));
}
