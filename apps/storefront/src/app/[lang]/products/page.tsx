import ProductsPage from "../filtered-products/page";
export { generateMetadata } from "../filtered-products/page";

export default function ProductsListing({ params }: { params: Promise<{ lang: string }> }) {
  return ProductsPage({ params, searchParams: Promise.resolve({}) });
}
