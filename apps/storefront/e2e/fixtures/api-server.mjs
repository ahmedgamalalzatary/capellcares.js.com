import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 4100);

function send(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*"
  });
  res.end(JSON.stringify(body));
}

const server = createServer((request, response) => {
  if (request.url === "/health") return send(response, 200, { ok: true });
  if (request.url?.startsWith("/api/v1/")) return send(response, 200, { items: [] });
  return send(response, 404, { error: "not found" });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`storefront e2e stub api listening on ${port}`);
});
