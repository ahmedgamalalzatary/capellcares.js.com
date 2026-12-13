import { StorefrontPageShell } from "@/shell/storefront-page-shell";
import { OrdersView } from "@/features/orders/components/orders-view";
import { resolveStorefrontPageContext } from "@/server/storefront-page-context";

export default async function OrdersPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang, dict } = await resolveStorefrontPageContext(params);

  return (
    <StorefrontPageShell
      breadcrumbItems={[{ label: dict.common.breadcrumbHome, href: `/${lang}/shop` }, { label: dict.orders.title }]}
      title={dict.orders.title}
    >
      <OrdersView lang={lang} dict={dict} />
    </StorefrontPageShell>
  );
}
import { noIndexMetadata } from "@/server/seo";

export const metadata = noIndexMetadata();
