/**
 * Headless Chrome for untrusted design HTML. The page's scripts run, so the browser gets no network
 * at all: every host resolves to nothing and every connection goes to a closed proxy, including
 * loopback and WebSockets. The profile is thrown away, the Chrome sandbox stays on, the DevTools
 * channel is a pipe rather than a port, and the whole run has a deadline that kills the browser.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Browser, LaunchOptions, Puppeteer } from "./core";

export const ISOLATION_ARGS: readonly string[] = [
  "--proxy-server=http://127.0.0.1:1",
  "--proxy-bypass-list=<-loopback>",
  "--host-resolver-rules=MAP * ~NOTFOUND",
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-extensions",
  "--no-pings",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--use-mock-keychain",
  "--mute-audio",
];

const UNSAFE_ARGS =
  /^--(no-sandbox|disable-setuid-sandbox|remote-debugging|allow-file-access|disable-web-security)/u;
const CLOSE_TIMEOUT_MS = 5_000;

export function isolatedOptions(options: LaunchOptions, signal?: AbortSignal): LaunchOptions {
  const own = (options.args ?? []).filter((arg) => !UNSAFE_ARGS.test(arg));
  return {
    ...options,
    headless: true,
    pipe: true,
    downloadBehavior: { policy: "deny" },
    args: [...new Set([...own, ...ISOLATION_ARGS])],
    ...(options.signal || !signal ? {} : { signal }),
  };
}

const guarded = new WeakMap<Puppeteer, { signal?: AbortSignal }>();

/**
 * Makes every launch through this puppeteer instance isolated, including launches made inside
 * upstream's own code, which takes no launch options. Returns the slot that carries a deadline.
 */
export function guardLaunch(puppeteer: Puppeteer): { signal?: AbortSignal } {
  let slot = guarded.get(puppeteer);
  if (!slot) {
    const current: { signal?: AbortSignal } = {};
    const launch = puppeteer.launch.bind(puppeteer);
    puppeteer.launch = (options) => launch(isolatedOptions(options, current.signal));
    guarded.set(puppeteer, current);
    slot = current;
  }
  return slot;
}

function killTree(browser: Browser): void {
  const child = browser.process();
  if (!child?.pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    }).on("error", () => {});
  }
  child.kill("SIGKILL");
}

export async function withDeadline<T>(
  operation: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          onTimeout();
          reject(
            new Error(
              `LYRE_DESIGN_CHECK_TIMEOUT: The browser did not finish within ${Math.round(timeoutMs / 1000)} seconds.`,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs one job in a fresh isolated browser and always removes the browser and its profile. */
export async function withBrowser<T>(
  input: { puppeteer: Puppeteer; executable: string; timeoutMs: number },
  run: (browser: Browser) => Promise<T>,
): Promise<T> {
  guardLaunch(input.puppeteer);
  const profile = await mkdtemp(path.join(tmpdir(), "amble-design-check-"));
  const stop = new AbortController();
  let browser: Browser | null = null;
  let stage = "starting the browser";
  try {
    return await withDeadline(
      (async () => {
        browser = await input.puppeteer.launch({
          executablePath: input.executable,
          userDataDir: profile,
          signal: stop.signal,
        });
        stage = "running the job in the browser";
        return run(browser);
      })(),
      input.timeoutMs,
      () => stop.abort(),
    ).catch((error: unknown) => {
      // Name where it stopped, so a timeout on one system can be told from a slow page.
      if (error instanceof Error && error.message.startsWith("LYRE_DESIGN_CHECK_TIMEOUT")) {
        throw new Error(`${error.message} It was ${stage}.`);
      }
      throw error;
    });
  } finally {
    const open = browser as Browser | null;
    if (open) {
      await withDeadline(open.close(), CLOSE_TIMEOUT_MS, () => killTree(open)).catch(() => {});
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(
      () => {},
    );
  }
}
