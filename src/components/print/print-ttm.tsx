import { COMPANY_OFFICE } from '@/lib/print/format';
import { paginate } from '@/lib/print/pagination';
import type { PrintFooterInfo, TtmPrintModel } from '@/lib/print/types';

import { PrintFooter, PrintSignatures } from './print-parts';

/** Formulir Tanda Terima Material mengikuti blanko TTM legacy. */
export function PrintTtm({ model, footer }: { model: TtmPrintModel; footer: PrintFooterInfo }) {
  const pages = paginate(model.items, model.linesPerPage);

  return (
    <>
      {pages.map((items, pageIndex) => {
        const isLastPage = pageIndex === pages.length - 1;

        return (
          <section
            className="print-document"
            key={pageIndex}
            aria-label={`TTM halaman ${pageIndex + 1} dari ${pages.length}`}
          >
            <header className="print-letterhead">
              <div>
                <div className="print-company-name">{COMPANY_OFFICE.name}</div>
                <div className="print-company-address">{COMPANY_OFFICE.address}</div>
              </div>
              <div className="print-doc-title">Tanda Terima Material</div>
            </header>

            <div className="print-meta">
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label print-meta-strong">NO TTM</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value print-meta-strong">
                  {model.formNumber || '....................'} - {model.systemNumber}
                </span>
              </div>
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label">Proyek</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">
                  {[model.projectCode, model.projectName].filter(Boolean).join(' / ')}
                </span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Lapangan / Kantor / Supplier</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.supplierName}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Distribusi</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">
                  Putih - Kantor &nbsp; Hijau - Proyek &nbsp; Merah - Arsip
                </span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">No. PO</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.poNumber}</span>
              </div>
            </div>

            <table className="print-table">
              <colgroup>
                <col style={{ width: '6%' }} />
                <col style={{ width: '48%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '26%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className="center">NO</th>
                  <th>NAMA BARANG</th>
                  <th className="center">BANYAKNYA</th>
                  <th className="center">SATUAN</th>
                  <th>KETERANGAN</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="center">
                      &nbsp;
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.no}>
                      <td className="center">{item.no}</td>
                      <td>{item.description}</td>
                      <td className="num">{item.qty}</td>
                      <td className="center">{item.uom}</td>
                      <td>{item.note}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {isLastPage ? (
              <>
                <div className="print-keterangan">
                  <div>
                    <div>No. Pol. Kendaraan : ...........................</div>
                    <div>Diterima Jam : ...........................</div>
                  </div>
                  <div>
                    <div>Tanggal : {model.date}</div>
                  </div>
                </div>

                {model.note ? <div className="print-note">Catatan : {model.note}</div> : null}

                <PrintSignatures signatures={model.signatures} columns={4} />
              </>
            ) : null}

            <PrintFooter info={footer} page={pageIndex + 1} totalPages={pages.length} />
          </section>
        );
      })}
    </>
  );
}
