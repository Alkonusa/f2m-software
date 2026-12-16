"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { apiRequest, errorMessage } from "@/lib/api";

export function LogoutButton() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    if (loading) return;
    setLoading(true);

    try {
      await apiRequest<undefined>("/api/auth/logout", { method: "POST" });
    } catch (error) {
      console.error("[logout] Gagal memanggil endpoint logout:", error);
      toast("warning", `Sesi lokal diakhiri, tetapi server gagal mengonfirmasi logout: ${errorMessage(error)}`);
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
