import { StorefrontPageShell } from "@/shell/storefront-page-shell";
import { CheckoutView } from "@/features/checkout/components/checkout-view";
import { resolveStorefrontPageContext } from "@/server/storefront-page-context";

export default async function CheckoutPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang, dict } = await resolveStorefrontPageContext(params);

  return (
    <StorefrontPageShell
      breadcrumbItems={[
        { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
        { label: dict.cart.title, href: `/${lang}/cart` },
        { label: dict.checkout.title }
      ]}
      title={dict.checkout.title}
    >
      <CheckoutView lang={lang} dict={dict} />
    </StorefrontPageShell>
  );
}
import { noIndexMetadata } from "@/server/seo";

export const metadata = noIndexMetadata();
