import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PortfolioProjectList } from "@/components/dashboard/portfolio-project-list";
import { AppShell } from "@/components/layout/app-shell";
import { requireAuth } from "@/server/auth";
import { getPortfolioSummary } from "@/server/services";

export const metadata: Metadata = {
  title: "Daftar Proyek - F2M Alkonusa Group",
};

/** Bergantung pada sesi (cookie) sehingga tidak dapat diprerender statis. */
export const instant = false;

export default async function DaftarProyekPage() {
  const user = await requireAuth();

  if (user.role === "ESTIMATOR") {
    redirect("/estimasi/budget");
  }

  const portfolio = await getPortfolioSummary(user.id);

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Daftar Proyek
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Seluruh proyek yang dapat Anda akses. Buka workspace untuk melihat kontrak, pengadaan,
            dan cash flow.
          </p>
        </div>
        <PortfolioProjectList
          role={user.role}
          projects={portfolio.projects}
          projectCount={portfolio.totals.projectCount}
        />
      </div>
    </AppShell>
  );
}
