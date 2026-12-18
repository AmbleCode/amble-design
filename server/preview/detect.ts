import { request } from "node:http";

/** Where common development servers listen. */
export const DEV_SERVER_PORTS = [3000, 3001, 4200, 4321, 5000, 5173, 5174, 8000, 8080, 8888];

/** True when the port answers with an HTML page. Only this computer's loopback is asked. */
function servesPage(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = request(
      { host: "localhost", port, path: "/", timeout: 700, headers: { accept: "text/html" } },
      (response) => {
        const type = String(response.headers["content-type"] ?? "");
        response.destroy();
        resolve(type.includes("text/html"));
      },
    );
    probe.on("timeout", () => probe.destroy());
    probe.on("error", () => resolve(false));
    probe.on("close", () => resolve(false));
    probe.end();
  });
}

export async function detectDevServers(
  ports: readonly number[] = DEV_SERVER_PORTS,
): Promise<{ url: string }[]> {
  const open = await Promise.all(ports.map(servesPage));
  return ports
    .filter((_port, index) => open[index])
    .map((port) => ({ url: `http://localhost:${port}/` }));
}
