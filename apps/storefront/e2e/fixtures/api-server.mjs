import { createServer } from "node:http";
import { categories, products, shopLayout } from "./data.mjs";

const port = Number(process.env.PORT ?? 4100);

function send(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*"
  });
  res.end(JSON.stringify(body));
}

function items(list) {
  return { items: list };
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
  const path = url.pathname;

  if (path === "/health") return send(response, 200, { ok: true });

  if (path === "/api/v1/products") return send(response, 200, items(products));
  const productMatch = path.match(/^\/api\/v1\/products\/([^/]+)$/);
  if (productMatch) {
    const product = products.find((item) => item.slug === decodeURIComponent(productMatch[1]));
    return product ? send(response, 200, product) : send(response, 404, { error: "not found" });
  }

  if (path === "/api/v1/categories") return send(response, 200, items(categories));
  if (path === "/api/v1/offers") return send(response, 200, items([]));
  if (path === "/api/v1/collections") return send(response, 200, items([]));
  if (path === "/api/v1/advices") return send(response, 200, items([]));
  if (path === "/api/v1/announcements") return send(response, 200, items([]));
  if (path === "/api/v1/shop-layout") return send(response, 200, shopLayout);
  if (path === "/api/suggestions") return send(response, 200, products);

  return send(response, 404, { error: "not found" });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`storefront e2e stub api listening on ${port}`);
});
