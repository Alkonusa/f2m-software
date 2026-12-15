"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";

export function LogoutButton() {
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    if (loading) return;
    setLoading(true);

    try {
      await apiRequest<undefined>("/api/auth/logout", { method: "POST" });
    } catch {
      // Sesi lokal tetap dibersihkan walau permintaan logout gagal.
    } finally {
      window.location.href = "/login";
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleLogout}
      loading={loading}
    >
      Keluar
    </Button>
  );
}
