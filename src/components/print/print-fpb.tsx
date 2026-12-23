import { COMPANY_OFFICE } from '@/lib/print/format';
import { paginate } from '@/lib/print/pagination';
import type { FpbPrintModel, PrintFooterInfo } from '@/lib/print/types';

import { PrintFooter, PrintSignatures } from './print-parts';

/** Formulir FPB (MaterialRequest maupun BudgetFpb) mengikuti blanko kertas asli. */
export function PrintFpb({ model, footer }: { model: FpbPrintModel; footer: PrintFooterInfo }) {
  const pages = paginate(model.items, model.linesPerPage);

  return (
    <>
      {pages.map((items, pageIndex) => {
        const isLastPage = pageIndex === pages.length - 1;

        return (
          <section
            className="print-document"
            key={pageIndex}
            aria-label={`FPB halaman ${pageIndex + 1} dari ${pages.length}`}
          >
            <header className="print-letterhead">
              <div>
                <div className="print-company-name">{COMPANY_OFFICE.name}</div>
                <div className="print-company-address">{COMPANY_OFFICE.address}</div>
              </div>
              <div className="print-doc-title">Formulir Permintaan Barang / Material</div>
            </header>

            <div className="print-meta">
              <div className="print-meta-row">
                <span className="print-meta-label">Tanggal</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.date}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Distribusi</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">
                  Putih - Kantor &nbsp; Hijau - Proyek &nbsp; Merah - Arsip
                </span>
              </div>
            </div>

            <div className="print-meta-block">
              <p>Dengan Hormat,</p>
              <p>Kepada Bagian Purchasing</p>
              <p>Bersama ini kami ingin meminta barang / material untuk :</p>
            </div>

            <div className="print-meta">
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label">Proyek / Deskripsi</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">
                  {[model.projectCode, model.projectName].filter(Boolean).join(' / ')}
                </span>
              </div>
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label">Lokasi / Alamat</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.projectLocation}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Jadwal Masuk Site</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value" />
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">NO FPB</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value print-meta-strong">{model.requestNumber}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Pengiriman</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">Dikirim / Ambil Sendiri</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">REV / STATUS</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">
                  {model.revision} / {model.statusLabel}
                </span>
              </div>
            </div>

            <table className="print-table">
              <colgroup>
                <col style={{ width: '5%' }} />
                <col style={{ width: '35%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className="center">NO</th>
                  <th>URAIAN</th>
                  <th className="center">BANYAKNYA</th>
                  <th className="center">SATUAN</th>
                  <th className="num">ESTIMASI HARGA SATUAN</th>
                  <th className="num">JUMLAH SATUAN</th>
                  <th>KETERANGAN</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="center">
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
                      <td className="num">{item.unitPrice}</td>
                      <td className="num">{item.amount}</td>
                      <td>{item.note}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {isLastPage ? (
              <>
                <div className="print-note">Note : {model.note}</div>
                <div className="print-approved">Tgl Approved : {model.approvedDate}</div>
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
