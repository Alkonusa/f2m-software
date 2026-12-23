import type { PrintFooterInfo, PrintSignature } from '@/lib/print/types';

export function PrintFooter({
  info,
  page,
  totalPages,
}: {
  info: PrintFooterInfo;
  page: number;
  totalPages: number;
}) {
  return (
    <footer className="print-footer">
      <span>
        Print Date : {info.date} Print Time : {info.time}
      </span>
      <span>
        Hal. {page} dari {totalPages}
      </span>
    </footer>
  );
}

export function PrintSignatures({
  signatures,
  columns,
}: {
  signatures: PrintSignature[];
  columns: 3 | 4;
}) {
  return (
    <div className={`print-signatures cols-${columns}`}>
      {signatures.map((signature) => (
        <div key={signature.label} className="print-signature">
          <div className="print-signature-label">{signature.label}</div>
          <div className="print-signature-space" />
          <div className="print-signature-name">
            {signature.name ? `( ${signature.name} )` : '(............................)'}
          </div>
        </div>
      ))}
    </div>
  );
}
