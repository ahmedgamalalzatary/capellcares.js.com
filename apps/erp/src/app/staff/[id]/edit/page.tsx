"use client";

import { use } from "react";
import { notFound, useRouter } from "next/navigation";
import { StaffEditorForm } from "@/features/staff/components/staff-editor-form";
import { toFormState } from "@/features/staff/lib/staff-form-state";
import { ForbiddenPage } from "@/shell/permission-gate";
import { AdminShell } from "@/shell/admin-shell";
import { Alert } from "@/shared/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";
import { FormSkeleton } from "@/shared/components/ui/skeleton";
import { useStaffEditor } from "@/features/staff/hooks/use-staff-editor";

export default function StaffEditPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);
  const staffId = Number(id);
  const { user, hydrated, staffUser, loading, error, missing } = useStaffEditor(staffId);

  if (!hydrated || !user) {
    return null;
  }

  if (user.role !== "admin") {
    return (
      <ForbiddenPage title="تعديل عضو" crumbs={[{ label: "فريق العمل", href: "/staff" }, { label: "غير مصرح" }]} message="إدارة فريق العمل متاحة للمسؤول الرئيسي فقط." />
    );
  }

  if (missing) {
    notFound();
  }

  if (loading) {
    return (
      <AdminShell title="تحميل العضو…" crumbs={[{ label: "فريق العمل", href: "/staff" }, { label: "تحميل" }]}>
        <FormSkeleton />
      </AdminShell>
    );
  }

  if (error || !staffUser) {
    return (
      <AdminShell title="تعذر تحميل العضو" crumbs={[{ label: "فريق العمل", href: "/staff" }, { label: "خطأ" }]}>
        <Card>
          <CardBody className="pt-5 sm:pt-6">
            <Alert tone="danger">{error ?? "تعذر تحميل بيانات العضو."}</Alert>
          </CardBody>
        </Card>
      </AdminShell>
    );
  }

  return (
    <AdminShell title={`تعديل: ${staffUser.name}`} crumbs={[{ label: "فريق العمل", href: "/staff" }, { label: "تعديل" }]}>
      <Card>
        <CardHeader title="بيانات العضو" description="حدّدي بيانات العضو وصلاحياته ثم احفظي التعديلات." />
        <CardBody>
          <StaffEditorForm
            mode="edit"
            staffId={staffUser.id}
            initialValues={toFormState(staffUser)}
            resetLabel="إعادة تعيين"
            onSuccess={() => {
              router.push("/staff");
            }}
          />
        </CardBody>
      </Card>
    </AdminShell>
  );
}
