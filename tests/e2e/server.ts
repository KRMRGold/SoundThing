import { createServer } from "vite";
import type { FullConfig } from "@playwright/test";

export default async function startServer(config: FullConfig) {
  const url = new URL(config.projects[0].use.baseURL!);
  const server = await createServer({
    define: { "import.meta.env.VITE_TEST_HOOKS": JSON.stringify("1") },
    server: { host: url.hostname, port: Number(url.port), strictPort: true },
  });
  try {
    await server.listen();
  } catch (error) {
    await server.close();
    throw error;
  }
  return () => server.close();
}
