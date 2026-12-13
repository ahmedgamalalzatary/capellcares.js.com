import { fetchProducts } from "@/infrastructure/api/client";

export async function GET(request: Request) {
  const lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "ar";
  const products = await fetchProducts({ lang, throwOnError: true });
  return Response.json(products.filter((product) =>
    product.status === "active" && !product.deletedAt && product.isBestseller
  ).slice(0, 10));
}
