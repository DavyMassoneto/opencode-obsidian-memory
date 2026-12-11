import { cleanDisk } from "./disk.ts";
import { startLaya } from "./laya.ts";

export default async function setup() {
  const server = await startLaya();
  process.env.MEMORY_TEST_LAYA_ENDPOINT = server.endpoint;
  process.env.MEMORY_TEST_LAYA_ROOT = server.root;
  process.env.MEMORY_TEST_FAILURE_DIAGNOSTICS = "1";
  return async () => {
    delete process.env.MEMORY_TEST_LAYA_ENDPOINT;
    delete process.env.MEMORY_TEST_LAYA_ROOT;
    delete process.env.MEMORY_TEST_FAILURE_DIAGNOSTICS;
    await server.stop();
    await cleanDisk();
  };
}
