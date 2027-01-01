import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { DEV_SERVER_PORTS, detectDevServers } from "./detect";

const open: Server[] = [];
async function listen(contentType: string | null): Promise<number> {
  const server = createServer((_request, response) => {
    if (contentType) response.setHeader("content-type", contentType);
    response.end("x");
  });
  open.push(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return (server.address() as AddressInfo).port;
}
afterEach(async () => {
  await Promise.all(
    open.splice(0).map((server) => new Promise((resolve) => server.close(() => resolve(null)))),
  );
});

describe("detectDevServers", () => {
  test("lists the usual development ports", () => {
    expect(DEV_SERVER_PORTS).toContain(5173);
    expect(DEV_SERVER_PORTS).toContain(3000);
    expect(new Set(DEV_SERVER_PORTS).size).toBe(DEV_SERVER_PORTS.length);
  });

  test("reports a port that answers with an html page", async () => {
    const port = await listen("text/html; charset=utf-8");
    expect(await detectDevServers([port])).toEqual([{ url: `http://localhost:${port}/` }]);
  });

  test("ignores servers that answer with something other than html", async () => {
    const json = await listen("application/json");
    const bare = await listen(null);
    expect(await detectDevServers([json, bare])).toEqual([]);
  });

  test("ignores ports nothing listens on and keeps the given order", async () => {
    const first = await listen("text/html");
    const closed = await listen("text/html");
    const index = open.findIndex((_server, i) => i === 1);
    await new Promise((resolve) => open[index]!.close(() => resolve(null)));
    const last = await listen("text/html");
    const found = await detectDevServers([first, closed, last]);
    expect(found.map((entry) => entry.url)).toEqual([
      `http://localhost:${first}/`,
      `http://localhost:${last}/`,
    ]);
  });

  test("an empty port list finds nothing", async () => {
    expect(await detectDevServers([])).toEqual([]);
  });
});
