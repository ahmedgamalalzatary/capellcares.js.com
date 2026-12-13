"use client";

import { ProductDiscountScreen } from "@/features/discounts/screens/product-discount-screen";

export default function ProductDiscountPage({ params }: { params: Promise<{ id: string }> }) {
  return <ProductDiscountScreen params={params} />;
}
