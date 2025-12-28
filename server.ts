import { resolve } from "path";

const rootDir = import.meta.dir;
const publicDir = resolve(rootDir, "public");
const alarmsPath = resolve(rootDir, "alarms.txt");
const levelsPath = resolve(rootDir, "levels.txt");
const appEntry = resolve(rootDir, "src", "app.ts");

const buildResult = await Bun.build({
  entrypoints: [appEntry],
  outdir: publicDir,
  target: "browser",
  minify: false,
});

if (!buildResult.success) {
  console.error("Client build failed:");
  for (const log of buildResult.logs) {
    console.error(log.message);
  }
  process.exit(1);
}

const server = Bun.serve({
  port: Number(process.env.PORT) || 3000,
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/config/alarms") {
      return new Response(Bun.file(alarmsPath), {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    if (url.pathname === "/config/levels") {
      return new Response(Bun.file(levelsPath), {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const requestPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const resolved = resolve(publicDir, "." + requestPath);

    if (!resolved.startsWith(publicDir)) {
      return new Response("Not found", { status: 404 });
    }

    const file = Bun.file(resolved);
    if (await file.exists()) {
      return new Response(file);
    }

    return new Response("Not found", { status: 404 });
  },
});

console.log(`Listening on http://localhost:${server.port}`);
