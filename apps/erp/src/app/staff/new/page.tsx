"use client";

import { StaffEditorForm } from "@/features/staff/components/staff-editor-form";
import { createEmptyStaffForm } from "@/features/staff/lib/staff-form-state";
import { ForbiddenPage } from "@/shell/permission-gate";
import { AdminShell } from "@/shell/admin-shell";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";

export default function StaffNewPage() {
  const { user, hydrated } = useAdminAuth();

  if (!hydrated || !user) {
    return null;
  }

  if (user.role !== "admin") {
    return (
      <ForbiddenPage title="إضافة عضو" crumbs={[{ label: "فريق العمل", href: "/staff" }, { label: "غير مصرح" }]} message="إدارة فريق العمل متاحة للمسؤول الرئيسي فقط." />
    );
  }

  return (
    <AdminShell title="إضافة عضو" crumbs={[{ label: "فريق العمل", href: "/staff" }, { label: "إضافة عضو" }]}>
      <Card>
        <CardHeader title="بيانات العضو" description="أنشئي حساب الموظف وحدّدي الصلاحيات المطلوبة له." />
        <CardBody>
          <StaffEditorForm initialValues={createEmptyStaffForm()} mode="create" />
        </CardBody>
      </Card>
    </AdminShell>
  );
}
