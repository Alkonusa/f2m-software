import { COMPANY_INVOICE_ADDRESS, COMPANY_NPWP } from '@/lib/print/format';
import { paginate } from '@/lib/print/pagination';
import type { PoPrintModel, PrintFooterInfo } from '@/lib/print/types';

import { PrintFooter, PrintSignatures } from './print-parts';

/** Formulir Purchase Order mengikuti PO legacy (Crystal Reports). */
export function PrintPo({ model, footer }: { model: PoPrintModel; footer: PrintFooterInfo }) {
  const pages = paginate(model.items, model.linesPerPage);

  return (
    <>
      {pages.map((items, pageIndex) => {
        const isLastPage = pageIndex === pages.length - 1;

        return (
          <section
            className="print-document"
            key={pageIndex}
            aria-label={`Purchase Order halaman ${pageIndex + 1} dari ${pages.length}`}
          >
            <header className="print-letterhead">
              <div>
                <div className="print-company-name">{COMPANY_NPWP.name}</div>
                <div className="print-company-address">{COMPANY_NPWP.address}</div>
                <div className="print-company-address">{COMPANY_NPWP.contact}</div>
              </div>
              <div>
                <div className="print-doc-title">Purchase Order</div>
                <div className="print-form-code">FM-PB-04 / 26-01-2016 / Rev.1</div>
              </div>
            </header>

            <div className="print-meta">
              <div className="print-meta-row">
                <span className="print-meta-label print-meta-strong">NO. PO</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value print-meta-strong">{model.poNumber}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Tanggal PO</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.poDate}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Proyek</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.projectCode}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">No Kontrak</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.contractNumber}</span>
              </div>
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label">Alamat Kirim Barang</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.deliveryAddress}</span>
              </div>
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label">FPB</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.fpbNumber}</span>
              </div>
              <div className="print-meta-row print-meta-full">
                <span className="print-meta-label print-meta-strong">Kepada YTH</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value print-meta-strong">{model.supplierName}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">UP</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value">{model.contactPerson}</span>
              </div>
              <div className="print-meta-row">
                <span className="print-meta-label">Telp / Fax</span>
                <span className="print-meta-colon">:</span>
                <span className="print-meta-value" />
              </div>
            </div>

            <table className="print-table">
              <colgroup>
                <col style={{ width: '5%' }} />
                <col style={{ width: '34%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '6%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '21%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className="center">NO</th>
                  <th>URAIAN</th>
                  <th className="num">VOL</th>
                  <th className="center">SAT</th>
                  <th className="num">HARGA SATUAN</th>
                  <th className="num">DISC</th>
                  <th className="num">JUMLAH</th>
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
                      <td className="num">{item.discount}</td>
                      <td className="num">{item.amount}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {isLastPage ? (
              <>
                <div className="print-totals">
                  <div className="print-totals-row">
                    <span>DISC1 AMT</span>
                    <strong>IDR {model.disc1Amount}</strong>
                  </div>
                  <div className="print-totals-row">
                    <span>DISC2 AMT</span>
                    <strong>IDR {model.disc2Amount}</strong>
                  </div>
                  <div className="print-totals-row">
                    <span>DISC3 AMT</span>
                    <strong>IDR {model.disc3Amount}</strong>
                  </div>
                  <div className="print-totals-row">
                    <span>PPN {model.taxPercent}</span>
                    <strong>IDR {model.taxAmount}</strong>
                  </div>
                  <div className="print-totals-row grand">
                    <span>TOTAL =</span>
                    <span>IDR {model.total}</span>
                  </div>
                </div>

                <div className="print-note">
                  Note : {model.note || 'Harap Cantumkan No. PO ini pada SJ, Faktur, Nota'}
                </div>

                <div className="print-keterangan">
                  <div>
                    <div>Tanggal Kirim : {model.poDate}</div>
                    <div>Alamat Kirim Nota : {COMPANY_INVOICE_ADDRESS}</div>
                    <div>Jadwal Masukkan Nota : Selasa pk 10.00 - 15.00 WIB</div>
                  </div>
                  <div>
                    <div>Lampiran Harus Lengkap</div>
                    <ul>
                      <li>Nota Invoice Asli</li>
                      <li>Faktur Pajak Asli</li>
                      <li>Surat Jalan Asli</li>
                      <li>Tanda Terima Material Asli</li>
                      <li>Copy PO</li>
                      <li>Surat Konfirmasi No. Rekening PT/CV (Nama Bank, a/c, a/n)</li>
                    </ul>
                  </div>
                  <div>
                    <div>Tgl Posting : {model.postedDate}</div>
                    <div>Tgl Approve : {model.approvedDate}</div>
                  </div>
                </div>

                <div className="print-note">
                  Note : Mohon ditandatangani dan difax kembali
                </div>

                <PrintSignatures signatures={model.signatures} columns={3} />
              </>
            ) : null}

            <PrintFooter info={footer} page={pageIndex + 1} totalPages={pages.length} />
          </section>
        );
      })}
    </>
  );
}
