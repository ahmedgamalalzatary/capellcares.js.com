"use client";

import { useEffect, useState } from "react";
import type { StaffUser } from "@/features/staff/types";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { api } from "@/infrastructure/api/client";

export function useStaffList() {
  const { user, hydrated } = useAdminAuth();
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<StaffUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete(target: StaffUser | null = pendingDelete) {
    if (!target) return;
    setDeleting(true);
    try {
      // A failed delete already shows the API client's error toast; the dialog stays open to try again.
      await api.del(`/api/erp/staff/${target.id}`);
      setStaffUsers((current) => current.filter((staffUser) => staffUser.id !== target.id));
      setPendingDelete(null);
    } catch {
      // Handled by the toast above.
    } finally {
      setDeleting(false);
    }
  }

  async function loadStaffManagement() {
    setLoading(true);
    try {
      const staffResponse = await api.get<{ items: StaffUser[] }>("/api/erp/staff");
      setStaffUsers(staffResponse.items);
    } catch {
      setStaffUsers([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!hydrated || user?.role !== "admin") return;
    void loadStaffManagement();
  }, [hydrated, user?.role]);

  return { user, hydrated, staffUsers, loading, pendingDelete, setPendingDelete, deleting, confirmDelete };
}
