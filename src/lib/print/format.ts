import { format, parseISO } from "date-fns";

import type { PrintFooterInfo } from "./types";

/**
 * Formatter dokumen cetak meniru software legacy:
 * - nominal & qty memakai pemisah ribuan dan dua desimal gaya `en-US`
 *   (`1,937,000.00`), karena itulah yang tercetak di PO asli;
 * - nama bulan berbahasa Inggris (`February`, `November`).
 */
const twoDecimals = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function finiteNumber(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = typeof value === "number" ? value : Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

/** Nominal uang dua desimal; kosong bila nilai tidak tersedia (blanko asli). */
export function printMoney(value: string | number | null | undefined): string {
  const parsed = finiteNumber(value);

  return parsed === null ? "" : twoDecimals.format(parsed);
}

/** Qty dua desimal; kosong bila nilai tidak tersedia. */
export function printQty(value: string | number | null | undefined): string {
  const parsed = finiteNumber(value);

  return parsed === null ? "" : twoDecimals.format(parsed);
}

/** Persentase dua desimal dengan tanda `%`. */
export function printPercent(
  value: string | number | null | undefined,
): string {
  const parsed = finiteNumber(value);

  return parsed === null ? "0.00%" : `${twoDecimals.format(parsed)}%`;
}

export type PrintDateStyle = "fpb" | "po" | "ttm";

/** Tanggal dokumen sesuai gaya masing-masing formulir legacy. */
export function printDate(
  value: string | null | undefined,
  style: PrintDateStyle = "fpb",
): string {
  if (!value) {
    return "";
  }

  const date = parseISO(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const pattern =
    style === "po"
      ? "d MMMM yyyy"
      : style === "ttm"
        ? "dd-MMMM-yyyy"
        : "dd MMMM yyyy";

  return format(date, pattern);
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Tanggal & jam cetak di zona WIB dengan gaya per dokumen:
 * FPB `22-Dec-2026 2:23:03PM`, PO `23-Dec-2026 20:12:33`,
 * TTM `12/23/2026 8:12:45 PM`.
 */
export function buildPrintFooterInfo(
  now: Date = new Date(),
  style: PrintDateStyle = "po",
): PrintFooterInfo {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? "";

  const day = part("day");
  const month = Number(part("month"));
  const year = part("year");
  const hour = Number(part("hour"));
  const minute = part("minute");
  const second = part("second");
  const meridiem = hour < 12 ? "AM" : "PM";
  const hour12 = hour % 12 || 12;

  if (style === "ttm") {
    return {
      date: `${part("month")}/${day}/${year}`,
      time: `${hour12}:${minute}:${second} ${meridiem}`,
    };
  }

  return {
    date: `${day}-${MONTH_SHORT[month - 1] ?? part("month")}-${year}`,
    time:
      style === "po"
        ? `${String(hour).padStart(2, "0")}:${minute}:${second}`
        : `${hour12}:${minute}:${second}${meridiem}`,
  };
}

/** Alamat kantor pusat (dipakai FPB & TTM, sesuai formulir asli). */
export const COMPANY_OFFICE = {
  name: "PT ALKONUSA TEKNIK INTI",
  address:
    "Jl. Margorejo Indah No. 505 Blok D, Sidosermo, Surabaya (Telp. 031 501 7887 / 031 501 8696)",
} as const;

/** Alamat NPWP perusahaan (dipakai kepala surat PO, sesuai PO asli). */
export const COMPANY_NPWP = {
  name: "PT ALKONUSA TEKNIK INTI",
  address:
    "Jl. Gading Kirana Utara Blok E 10 NO. 37 Kelapa Gading Barat, Kelapa Gading - Jakarta Utara DKI JAKARTA",
  contact: "Telp. 021-45877234 Fax. 021-45877235-1",
} as const;

/** Alamat pengiriman nota perusahaan pada PO asli. */
export const COMPANY_INVOICE_ADDRESS = "JL. MARGOREJO INDAH BLOK D NO. 505";
