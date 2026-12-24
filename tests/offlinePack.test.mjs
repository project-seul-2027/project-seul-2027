import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

test("a failed refresh preserves the last offline pack and missing documents invalidate it", async () => {
  const storage = new Map();
  const caches = {
    async open(name) {
      if (!storage.has(name)) storage.set(name, new Map());
      const files = storage.get(name);
      return {
        put: async (key, response) => files.set(key, response),
        match: async (key) => files.get(key)?.clone(),
        keys: async () => Array.from(files.keys(), (url) => ({ url })),
      };
    },
    keys: async () => [...storage.keys()],
    delete: async (name) => storage.delete(name),
  };
  let fail = false;
  const source = readFileSync("src/offline/offlinePack.ts", "utf8")
    .replace(/^import .*$/gm, "")
    .replace(/^export /gm, "");
  const context = vm.createContext({
    window: new EventTarget(), Event,
    caches,
    URL,
    Response,
    crypto: webcrypto,
    BUILD_ID: "test",
    TRIP_META: { pdfPath: "trip.pdf" },
    navigator: { serviceWorker: {} },
    document: { baseURI: "https://localhost/", querySelectorAll: () => [] },
    fetch: async (url) => {
      if (url.endsWith("offline-manifest.json"))
        return Response.json({
          build: "test",
          files: [{ url: "trip.js", bytes: 1 }],
        });
      if (fail && url.endsWith(".pdf")) throw new Error("offline");
      return new Response("ok");
    },
  });
  const pack = vm.runInContext(
    stripTypeScriptTypes(source) +
      "\n;({downloadPack,getPackState,removePack})",
    context
  );
  await pack.downloadPack(() => {});
  assert.equal((await pack.getPackState()).installed, true);
  fail = true;
  await assert.rejects(pack.downloadPack(() => {}));
  assert.equal((await pack.getPackState()).installed, true);
  for (const files of storage.values())
    files.delete("https://localhost/trip.pdf");
  assert.equal((await pack.getPackState()).installed, false);
  await pack.removePack();
  assert.equal(storage.size, 0);
});
