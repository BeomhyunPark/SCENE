// D7 (#582) 확인용(B6의 serve.cjs와 같다): frontend/nginx.conf와 같은 규칙으로 빌드 결과물(dist)을 띄우고 /api를 로컬 서버(8080)로 넘긴다.
// nginx가 없는 클라우드 세션에서 쓴다. Usage: node serve.cjs <distDir> <port>
const http = require("http");
const fs = require("fs");
const path = require("path");
const [dist, port] = [process.argv[2], Number(process.argv[3] ?? 4173)];
const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json" };
http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/")) {
      const up = http.request({ host: "127.0.0.1", port: 8080, path: req.url, method: req.method, headers: { ...req.headers, "x-forwarded-proto": "https" } }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      });
      up.on("error", () => { res.writeHead(502); res.end(); });
      req.pipe(up);
      return;
    }
    const send = (file, cacheControl) => {
      res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream", "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff" });
      fs.createReadStream(file).pipe(res);
    };
    const file = path.join(dist, decodeURIComponent(url.pathname));
    const exists = file.startsWith(dist) && fs.existsSync(file) && fs.statSync(file).isFile();
    if (url.pathname === "/sw.js") return exists ? send(file, "no-store, max-age=0") : (res.writeHead(404), res.end());
    if (url.pathname === "/manifest.webmanifest") return send(file, "no-cache");
    if (url.pathname.startsWith("/assets/")) return exists ? send(file, "public, immutable, max-age=31536000") : (res.writeHead(404), res.end());
    send(exists ? file : path.join(dist, "index.html"), "no-cache");
  })
  .listen(port, () => console.log(`serving ${dist} on ${port}`));
