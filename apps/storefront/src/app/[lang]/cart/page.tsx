import { StorefrontPageShell } from "@/shell/storefront-page-shell";
import { CartView } from "@/features/cart/components/cart-view";
import { resolveStorefrontPageContext } from "@/server/storefront-page-context";

export default async function CartPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang, dict } = await resolveStorefrontPageContext(params);

  return (
    <StorefrontPageShell
      breadcrumbItems={[{ label: dict.common.breadcrumbHome, href: `/${lang}/shop` }, { label: dict.cart.title }]}
      title={dict.cart.title}
    >
      <CartView lang={lang} dict={dict} />
    </StorefrontPageShell>
  );
}
import { noIndexMetadata } from "@/server/seo";

export const metadata = noIndexMetadata();
