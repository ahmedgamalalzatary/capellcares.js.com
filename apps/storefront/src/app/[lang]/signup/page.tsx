import { Suspense } from "react";
import { AuthForm } from "@/features/auth/components/auth-forms";
import { resolveStorefrontPageContext } from "@/server/storefront-page-context";

export default async function SignupPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang, dict } = await resolveStorefrontPageContext(params);
  return (
    <main className="container">
      {/* See the login page: useSearchParams needs a Suspense boundary. */}
      <Suspense>
        <AuthForm mode="signup" lang={lang} dict={dict} />
      </Suspense>
    </main>
  );
}
import { noIndexMetadata } from "@/server/seo";

export const metadata = noIndexMetadata();
