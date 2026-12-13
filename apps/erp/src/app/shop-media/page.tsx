"use client";

import { AdminShell } from "@/shell/admin-shell";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { ForbiddenPage } from "@/shell/permission-gate";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { canReadErpModule, canUpdateErpModule } from "@/infrastructure/session/erp-permissions";
import { AnnouncementsEditor } from "@/features/shop-media/components/announcements-editor";
import { ShopLayoutEditor } from "@/features/shop-media/components/shop-layout-editor";
import { useShopMediaPage } from "@/features/shop-media/hooks/use-shop-media-page";

const tabs = [
  { value: "layout", label: "ترتيب صفحة المتجر" },
  { value: "announcements", label: "شريط الإعلانات" }
] as const;

export default function ShopMediaScreen() {
  const { user } = useAdminAuth();
  const page = useShopMediaPage();

  if (!canReadErpModule(user, "shop_media")) {
    return (
      <ForbiddenPage title="وسائط المتجر" crumbs={[{ label: "وسائط المتجر" }]} message="لا تملكين صلاحية الوصول إلى وسائط المتجر." />
    );
  }

  const canEdit = canUpdateErpModule(user, "shop_media");

  return (
    <AdminShell
      title="وسائط المتجر"
      crumbs={[{ label: "وسائط المتجر" }]}
      description="ترتيب أقسام صفحة المتجر وصورها، وشريط الإعلانات."
    >
      <div className="grid gap-5">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="وسائط المتجر">
          {tabs.map((entry) => (
            <Button
              key={entry.value}
              variant={page.tab === entry.value ? "primary" : "ghost"}
              size="sm"
              role="tab"
              aria-selected={page.tab === entry.value}
              onClick={() => page.setTab(entry.value)}
            >
              {entry.label}
            </Button>
          ))}
        </div>

        {page.tab === "announcements" ? (
          <AnnouncementsEditor
            announcementItems={page.announcementItems}
            barStatus={page.barStatus}
            announcementsDirty={page.announcementsDirty}
            savingAnnouncements={page.savingAnnouncements}
            canEdit={canEdit}
            collapsedItems={page.collapsedItems}
            toggleCollapsedItem={page.toggleCollapsedItem}
            markAnnouncementsDirty={page.markAnnouncementsDirty}
            setBarStatusDirty={page.setBarStatusDirty}
            saveAnnouncements={page.saveAnnouncements}
            addAnnouncement={page.addAnnouncement}
          />
        ) : null}

        {/* Kept mounted while hidden so unsaved layout edits survive switching tabs. */}
        <div hidden={page.tab !== "layout"}>
          <ShopLayoutEditor
            storedBlocks={page.shopPageBlocks ?? []}
            categories={page.categories}
            categoriesAvailable={canReadErpModule(user, "categories")}
            canEdit={canEdit}
            targetOptionsByType={page.targetOptionsByType}
            hasMissingTarget={page.hasMissingTarget}
            collapsedSections={page.collapsedSections}
            toggleCollapsedSection={page.toggleCollapsed}
            collapsedItems={page.collapsedItems}
            toggleCollapsedItem={page.toggleCollapsedItem}
          />
        </div>

        {page.error ? <Alert tone="danger">{page.error}</Alert> : null}
      </div>
    </AdminShell>
  );
}
