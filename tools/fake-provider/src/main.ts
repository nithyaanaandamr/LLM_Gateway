// CLI: starts the fake provider. FAKE_PROVIDER_PORT sets the port (default 4010).
import { startFakeProvider } from "./index.ts";

const port = Number(process.env["FAKE_PROVIDER_PORT"] ?? 4010);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error("FAKE_PROVIDER_PORT must be a port number.");
}
const provider = await startFakeProvider({ port });
console.log(`fake-provider listening on ${provider.url}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void provider.close().then(() => process.exit(0)));
}
