// Runs inside the dev server, never in the browser: keeps recordings as files in the project's recordings folder.

import { mkdir, readdir, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

const NAME = /^[a-z0-9][a-z0-9-]{0,120}(\.wav|(\.replaced)?\.json)$/;
const BIGGEST = 40e6;
const HERE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** Only this app's own pages, opened on this computer, may read or save. */
function own(req: IncomingMessage) {
  const { host = "", origin } = req.headers;
  return HERE.test(host) && req.headers["sec-fetch-site"] === "same-origin" && (origin ? origin === `http://${host}` : req.method === "GET");
}

async function body(req: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    if ((size += part.length) > BIGGEST) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

const fits = (name: string, data: Buffer) => {
  if (name.endsWith(".wav")) return data.length > 44 && data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WAVE";
  try { return typeof JSON.parse(data.toString("utf8")) === "object"; } catch { return false; }
};

export function handler(folder: string) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const answer = (status: number, value: unknown = null) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(value));
    };
    try {
      const name = (req.url ?? "/").replace(/\?.*$/, "").slice(1);
      if (!own(req)) return answer(403);
      if (req.method === "GET" && !name) return answer(200, { folder, names: (await readdir(folder).catch(() => [])).filter((n) => NAME.test(n)) });
      if (req.method !== "PUT") return answer(405);
      if (!NAME.test(name)) return answer(400);
      if (Number(req.headers["content-length"]) > BIGGEST) return answer(413);
      const data = await body(req);
      if (!data) return answer(413);
      if (!fits(name, data)) return answer(400);
      await mkdir(folder, { recursive: true });
      // "wx" refuses to touch a file that is already there.
      await writeFile(join(folder, name), data, { flag: "wx" });
      answer(201);
    } catch (err) {
      answer((err as NodeJS.ErrnoException).code === "EEXIST" ? 409 : 500);
    }
  };
}
