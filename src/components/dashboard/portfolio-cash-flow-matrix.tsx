import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { PortfolioMonthDTO, PortfolioSummaryDTO } from '@/server/services';
import { formatCurrency, periodLabel } from '@/lib/format';

const cellClass =
  'border-b border-slate-200 px-3 py-2 text-right text-sm tabular-nums whitespace-nowrap';
const headCellClass =
  'border-b border-slate-200 px-3 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-slate-700';

function balanceTone(value: string): string {
  return Number(value) < 0 ? 'font-semibold text-rose-700' : 'font-semibold text-slate-900';
}

/**
 * Matriks arus kas portofolio per bulan:
 * Cash In & Cash Out (rencana/realisasi) lalu saldo kumulatifnya.
 *
 * Seluruh angka berasal dari `PortfolioMonthDTO`/`totals` yang dihitung server
 * dengan `decimal.js`; komponen ini hanya merender.
 */
export function PortfolioCashFlowMatrix({
  months,
  totals,
}: {
  months: PortfolioMonthDTO[];
  totals: PortfolioSummaryDTO['totals'];
}) {
  return (
    <Card>
      <CardHeader
        title="Matriks Arus Kas Portofolio"
        description="Cash In dan Cash Out per bulan. Saldo proyeksi memakai seluruh komitmen; saldo realisasi hanya kas yang sudah terjadi."
        action={<Badge tone="neutral">{months.length} bulan</Badge>}
      />
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] border-collapse text-sm">
            <caption className="sr-only">
              Matriks arus kas portofolio bulanan: Cash In, Cash Out, dan saldo kumulatif
            </caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-left">
                <th
                  scope="col"
                  className="border-b border-slate-200 px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Periode
                </th>
                <th scope="col" className={headCellClass}>
                  Cash In Rencana
                </th>
                <th scope="col" className={headCellClass}>
                  Cash In Realisasi
                </th>
                <th scope="col" className={headCellClass}>
                  Cash Out Rencana
                </th>
                <th scope="col" className={headCellClass}>
                  Cash Out Realisasi
                </th>
                <th scope="col" className={headCellClass}>
                  Nett Proyeksi
                </th>
                <th scope="col" className={headCellClass}>
                  Saldo Proyeksi
                </th>
                <th scope="col" className={headCellClass}>
                  Saldo Realisasi
                </th>
              </tr>
            </thead>
            <tbody>
              {months.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-8 text-center text-sm text-slate-500"
                  >
                    Belum ada data arus kas untuk ditampilkan.
                  </td>
                </tr>
              ) : (
                months.map((month) => (
                  <tr
                    key={`${month.periodYear}-${month.periodMonth}`}
                    className="odd:bg-white even:bg-slate-50/60 hover:bg-indigo-50/40"
                  >
                    <th
                      scope="row"
                      className="border-b border-slate-200 px-3 py-2 text-left text-sm font-medium whitespace-nowrap text-slate-900"
                    >
                      {periodLabel(month.periodYear, month.periodMonth)}
                      {month.isCumulativeDeficit ? (
                        <span className="ml-2 inline-flex align-middle">
                          <Badge tone="warning">Defisit</Badge>
                        </span>
                      ) : null}
                      {month.isRealizedDeficit ? (
                        <span className="ml-2 inline-flex align-middle">
                          <Badge tone="danger">Defisit Realisasi</Badge>
                        </span>
                      ) : null}
                    </th>
                    <td className={`${cellClass} text-emerald-700`}>
                      {formatCurrency(month.totalCashIn)}
                    </td>
                    <td className={`${cellClass} text-emerald-600`}>
                      {formatCurrency(month.cashInRealized)}
                    </td>
                    <td className={`${cellClass} text-rose-600`}>
                      {formatCurrency(month.cashOutPlanned)}
                    </td>
                    <td className={`${cellClass} text-rose-700`}>
                      {formatCurrency(month.cashOutRealized)}
                    </td>
                    <td className={cellClass}>{formatCurrency(month.nettCashFlow)}</td>
                    <td className={`${cellClass} ${balanceTone(month.cumulativeCashBalance)}`}>
                      {formatCurrency(month.cumulativeCashBalance)}
                    </td>
                    <td
                      className={`${cellClass} ${balanceTone(month.cumulativeCashBalanceRealized)}`}
                    >
                      {formatCurrency(month.cumulativeCashBalanceRealized)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-100">
                <th
                  scope="row"
                  className="px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Total
                </th>
                <td className="px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(totals.totalCashIn)}
                </td>
                <td className="px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(totals.totalCashInRealized)}
                </td>
                <td className="px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-rose-700">
                  {formatCurrency(totals.totalCashOutPlanned)}
                </td>
                <td className="px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-rose-700">
                  {formatCurrency(totals.totalCashOutRealized)}
                </td>
                <td className="px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-slate-900">
                  {formatCurrency(totals.closingCashBalance)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right text-sm tabular-nums ${balanceTone(totals.closingCashBalance)}`}
                >
                  {formatCurrency(totals.closingCashBalance)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right text-sm tabular-nums ${balanceTone(totals.closingCashBalanceRealized)}`}
                >
                  {formatCurrency(totals.closingCashBalanceRealized)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
