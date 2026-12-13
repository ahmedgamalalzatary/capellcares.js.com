import { noIndexMetadata } from "@/server/seo";
import { StorefrontPageShell } from "@/shell/storefront-page-shell";
import { PaymobResult } from "@/features/payments/components/paymob-result";
import { resolveStorefrontPageContext } from "@/server/storefront-page-context";

export const metadata = noIndexMetadata();

export default async function PaymentResultPage({ params, searchParams }: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ checkoutId?: string | string[] }>;
}) {
  const { lang, dict } = await resolveStorefrontPageContext(params);
  const returnCheckoutId = (await searchParams).checkoutId;
  return (
    <StorefrontPageShell title={dict.checkout.payment} eyebrow={dict.checkout.eyebrow}
      breadcrumbItems={[{ label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
        { label: dict.checkout.title, href: `/${lang}/checkout` }, { label: dict.checkout.payment }]}>
      <PaymobResult lang={lang} dict={dict}
        returnCheckoutId={typeof returnCheckoutId === "string" ? returnCheckoutId : undefined} />
    </StorefrontPageShell>
  );
}

export const dynamic = "force-dynamic";
