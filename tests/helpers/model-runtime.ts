import { cleanDisk } from "./disk.ts";
import { startLaya } from "./laya.ts";

export default async function setup() {
  const server = await startLaya();
  process.env.MEMORY_TEST_LAYA_ENDPOINT = server.endpoint;
  process.env.MEMORY_TEST_LAYA_ROOT = server.root;
  return async () => {
    delete process.env.MEMORY_TEST_LAYA_ENDPOINT;
    delete process.env.MEMORY_TEST_LAYA_ROOT;
    await server.stop();
    await cleanDisk();
  };
}
