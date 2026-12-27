// A built copy of the site and a real browser to open it with. CHROME can name a Chromium that is installed already, and
// BROWSER=firefox or BROWSER=webkit takes another kind: the ones that Playwright has for these names.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium, firefox, webkit } from "playwright-core";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webp": "image/webp" };

export async function openSite(port = 8590) {
  const root = new URL("../../dist/", import.meta.url).pathname;
  const server = http.createServer((request, response) => {
    const file = path.join(root, path.normalize(new URL(request.url, "http://x").pathname).replace(/\/$/, "/index.html"));
    if (!file.startsWith(root) || !fs.existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(fs.readFileSync(file));
  }).listen(port, "127.0.0.1");
  const { BROWSER = "chromium", CHROME } = process.env, chrome = BROWSER === "chromium" && CHROME;
  const browser = await { chromium, firefox, webkit }[BROWSER].launch(chrome ? { executablePath: chrome } : {});
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } }), errors = [];
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  process.once("uncaughtException", async (error) => {
    console.error(error, "\non the page:", await page.locator("#toast").textContent().catch(() => "nothing"), errors);
    process.exit(1);
  });
  return { page, errors, url: `http://127.0.0.1:${port}/`, close: async () => { await browser.close(); server.close(); } };
}
