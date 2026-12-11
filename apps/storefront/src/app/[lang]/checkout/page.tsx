import { StorefrontPageShell } from "@/components/layout/storefront-page-shell";
import { CheckoutView } from "@/components/checkout/checkout-view";
import { resolveStorefrontPageContext } from "@/lib/storefront-page-context";

export default async function CheckoutPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang, dict } = await resolveStorefrontPageContext(params);

  return (
    <StorefrontPageShell
      breadcrumbItems={[
        { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
        { label: dict.cart.title, href: `/${lang}/cart` },
        { label: dict.checkout.title }
      ]}
      eyebrow={dict.checkout.eyebrow}
      title={dict.checkout.title}
    >
      <CheckoutView lang={lang} dict={dict} />
    </StorefrontPageShell>
  );
}
import { noIndexMetadata } from "@/lib/seo";

export const metadata = noIndexMetadata();

export const dynamic = "force-dynamic";
