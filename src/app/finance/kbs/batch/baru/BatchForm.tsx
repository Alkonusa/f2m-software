'use client';

import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { formatRupiahKbs } from '@/core/engine/kbs/batch';
import { SubmitButton } from '../../SubmitButton';

type Project = { id: string; name: string };
type Coa = { id: string; code: string; name: string; defaultTipeBayar: string; defaultKanalBayar: string | null; wajibAccHrd: boolean };
type Entity = { id: string; name: string };
type CfRow = { uraian: string; nominal: string; coaId: string; mulai: string; selesai: string; tipe: string; kanal: string };
type RealRow = { uraian: string; nominal: string; coaId: string };

const emptyCf = (): CfRow => ({ uraian: '', nominal: '', coaId: '', mulai: '', selesai: '', tipe: 'TOPUP_KBS', kanal: 'KANTOR' });
const emptyReal = (): RealRow => ({ uraian: '', nominal: '', coaId: '' });

export default function BatchForm({ projects, coas, entities, action }: { projects: Project[]; coas: Coa[]; entities: Entity[]; action: (fd: FormData) => void | Promise<void> }) {
  const [siklusKe, setSiklusKe] = useState('1');
  const [periodeMulai, setPeriodeMulai] = useState('');
  const [periodeSelesai, setPeriodeSelesai] = useState('');
  const [cfRows, setCfRows] = useState<CfRow[]>([emptyCf()]);
  const [realRows, setRealRows] = useState<RealRow[]>([]);

  const totalCf = useMemo(() => cfRows.reduce((a, r) => { try { const d = new Decimal(r.nominal || '0'); return d.isFinite() ? a.plus(d) : a; } catch { return a; } }, new Decimal(0)), [cfRows]);
  const totalReal = useMemo(() => realRows.reduce((a, r) => { try { const d = new Decimal(r.nominal || '0'); return d.isFinite() ? a.plus(d) : a; } catch { return a; } }, new Decimal(0)), [realRows]);

  const setCf = (i: number, patch: Partial<CfRow>) => setCfRows((rows) => rows.map((r, idx) => idx === i ? { ...r, ...patch } : r));
  const setReal = (i: number, patch: Partial<RealRow>) => setRealRows((rows) => rows.map((r, idx) => idx === i ? { ...r, ...patch } : r));

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="clientRequestId" value={typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now())} />
      <Card>
        <CardHeader title="Informasi Batch" description="Siklus 1: hanya Rencana CF. Siklus 2+: wajib isi Realisasi BKK periode sebelumnya." />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Proyek" htmlFor="projectId" required>
            <Select id="projectId" name="projectId" required defaultValue=""><option value="" disabled>Pilih proyek…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </Field>
          <Field label="Entitas/PT" htmlFor="entitasId">
            <Select id="entitasId" name="entitasId" defaultValue=""><option value="">(Opsional)</option>{entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>
          </Field>
          <Field label="Siklus Ke" htmlFor="siklusKe" required>
            <Input id="siklusKe" name="siklusKe" type="number" min={1} value={siklusKe} onChange={(e) => setSiklusKe(e.target.value)} required />
          </Field>
          <Field label="Periode Mulai" htmlFor="periodeMulai" required>
            <Input id="periodeMulai" name="periodeMulai" type="date" required value={periodeMulai} onChange={(e) => { setPeriodeMulai(e.target.value); setCfRows((rows) => rows.map(r => ({...r, mulai: r.mulai || e.target.value}))); }} />
          </Field>
          <Field label="Periode Selesai" htmlFor="periodeSelesai" required>
            <Input id="periodeSelesai" name="periodeSelesai" type="date" required value={periodeSelesai} onChange={(e) => { setPeriodeSelesai(e.target.value); setCfRows((rows) => rows.map(r => ({...r, selesai: r.selesai || e.target.value}))); }} />
          </Field>
          <Field label="Catatan" htmlFor="note">
            <Input id="note" name="note" placeholder="Opsional" />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Rencana CF (Pengajuan)" description="Item TOPUP_KBS masuk kartel KBS; DIRECT_PAY dibayar langsung (tidak masuk kartel)."
          action={<Button type="button" variant="outline" size="sm" leadingIcon={<Plus aria-hidden className="size-4" />} onClick={() => setCfRows((r) => [...r, emptyCf()])}>Tambah Baris</Button>} />
        <CardBody className="space-y-3">
          {cfRows.map((row, i) => (
            <div key={i} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 lg:grid-cols-6 sm:items-end">
              <Field label="Uraian" htmlFor={`cfu-${i}`} required><Input id={`cfu-${i}`} name="cf_uraian" required value={row.uraian} onChange={(e) => setCf(i, { uraian: e.target.value })} /></Field>
              <Field label="Nominal Diajukan (Rp)" htmlFor={`cfn-${i}`} required><Input id={`cfn-${i}`} name="cf_nominal" type="number" min="0" step="1000" required value={row.nominal} onChange={(e) => setCf(i, { nominal: e.target.value })} /></Field>
              <Field label="COA (opsional)" htmlFor={`cfc-${i}`}><Select id={`cfc-${i}`} name="cf_coaId" value={row.coaId} onChange={(e) => {
                const coa = coas.find(c=>c.id===e.target.value); setCf(i,{ coaId:e.target.value, tipe: coa?.defaultTipeBayar || row.tipe, kanal: coa?.defaultKanalBayar || row.kanal });
              }}><option value="">-</option>{coas.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</Select></Field>
              <Field label="Tipe Bayar" htmlFor={`cft-${i}`}><Select id={`cft-${i}`} name="cf_tipe" value={row.tipe} onChange={(e)=>setCf(i,{tipe:e.target.value})}><option value="TOPUP_KBS">TOPUP_KBS</option><option value="DIRECT_PAY">DIRECT_PAY</option></Select></Field>
              <Field label="Kanal Bayar" htmlFor={`cfk-${i}`}><Select id={`cfk-${i}`} name="cf_kanal" value={row.kanal} onChange={(e)=>setCf(i,{kanal:e.target.value})}><option value="SMEP">SMEP</option><option value="BU_LULUK">BU Luluk</option><option value="BU_REGINA">BU Regina</option><option value="KANTOR">Kantor</option></Select></Field>
              <div className="flex items-end gap-2">
                <input type="hidden" name="cf_mulai" value={row.mulai || periodeMulai} />
                <input type="hidden" name="cf_selesai" value={row.selesai || periodeSelesai} />
                <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" aria-label={`Hapus baris CF ${i+1}`} onClick={() => setCfRows((rows)=> rows.length===1?rows: rows.filter((_,idx)=>idx!==i))}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          ))}
          <div className="flex justify-end text-sm">Total CF diajukan: <span className="ml-2 font-semibold text-slate-900">{formatRupiahKbs(totalCf)}</span></div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Realisasi BKK (Siklus 2+)" description="Isi untuk siklus 2+ (pengembalian bon/BKK periode sebelumnya). Siklus 1 boleh kosong."
          action={<Button type="button" variant="outline" size="sm" leadingIcon={<Plus aria-hidden className="size-4" />} onClick={() => setRealRows((r) => [...r, emptyReal()])}>Tambah Baris</Button>} />
        <CardBody className="space-y-3">
          {realRows.length === 0 ? <p className="text-sm text-slate-500">Belum ada baris realisasi. (Wajib untuk Siklus 2+)</p> : realRows.map((row, i) => (
            <div key={i} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-[1fr_220px_220px_auto] sm:items-end">
              <Field label="Uraian BKK" htmlFor={`ru-${i}`} required><Input id={`ru-${i}`} name="real_uraian" required value={row.uraian} onChange={(e)=>setReal(i,{uraian:e.target.value})} /></Field>
              <Field label="Nominal Klaim (Rp)" htmlFor={`rn-${i}`} required><Input id={`rn-${i}`} name="real_nominal" type="number" min="0" step="1000" required value={row.nominal} onChange={(e)=>setReal(i,{nominal:e.target.value})} /></Field>
              <Field label="COA (opsional)" htmlFor={`rc-${i}`}><Select id={`rc-${i}`} name="real_coaId" value={row.coaId} onChange={(e)=>setReal(i,{coaId:e.target.value})}><option value="">-</option>{coas.map((c)=><option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</Select></Field>
              <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" aria-label={`Hapus baris realisasi ${i+1}`} onClick={() => setRealRows((rows)=> rows.filter((_,idx)=>idx!==i))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          {realRows.length > 0 ? <div className="flex justify-end text-sm">Total BKK klaim: <span className="ml-2 font-semibold text-slate-900">{formatRupiahKbs(totalReal)}</span></div> : null}
        </CardBody>
      </Card>

      <div className="flex flex-wrap gap-2 justify-end">
        <SubmitButton name="mode" value="draft" variant="outline" pendingLabel="Menyimpan...">Simpan Draft</SubmitButton>
        <SubmitButton name="mode" value="submit" pendingLabel="Mengajukan...">Ajukan Batch</SubmitButton>
      </div>
    </form>
  );
}
