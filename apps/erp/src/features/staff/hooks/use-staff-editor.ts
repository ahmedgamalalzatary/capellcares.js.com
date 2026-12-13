"use client";

import { useEffect, useState } from "react";
import type { StaffUser } from "@/features/staff/types";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { api } from "@/infrastructure/api/client";
import { getErrorMessage } from "@/shared/lib/errors";

export function useStaffEditor(staffId: number) {
  const { user, hydrated } = useAdminAuth();
  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!hydrated || user?.role !== "admin") {
      return;
    }

    if (!Number.isInteger(staffId) || staffId <= 0) {
      setMissing(true);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setMissing(false);

    api.get<{ item: StaffUser }>(`/api/erp/staff/${staffId}`)
      .then((response) => {
        if (active) setStaffUser(response.item);
      })
      .catch((loadError: Error & { status?: number }) => {
        if (!active) return;
        if (loadError.status === 404) {
          setMissing(true);
          return;
        }
        setError(getErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [hydrated, staffId, user?.role]);

  return { user, hydrated, staffUser, loading, error, missing };
}
