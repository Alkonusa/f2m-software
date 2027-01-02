'use client';

import { RotateCcw, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiRequest, errorMessage, fieldErrorMessage } from '@/lib/api';
import type { ProjectDetailDTO } from '@/lib/dto';
import { monthName } from '@/lib/format';
import { PROJECT_STATUS_LABELS } from '@/lib/roles';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

interface IdentityForm {
  name: string;
  location: string;
  ownerName: string;
  companyName: string;
  status: string;
  startDate: string;
  startYear: string;
  startMonth: string;
  endYear: string;
  endMonth: string;
}

function identityFromProject(project: ProjectDetailDTO): IdentityForm {
  return {
    name: project.name,
    location: project.location ?? '',
    ownerName: project.ownerName ?? '',
    companyName: project.companyName ?? '',
    status: project.status,
    startDate: project.startDate ?? '',
    startYear: String(project.cashFlow.startYear),
    startMonth: String(project.cashFlow.startMonth),
    endYear: String(project.cashFlow.endYear),
    endMonth: String(project.cashFlow.endMonth),
  };
}

function yearOptions(anchor: number): number[] {
  return Array.from({ length: 14 }, (_, index) => anchor - 3 + index);
}

/**
 * Form Identitas Proyek dan rentang Cash Flow.
 */
export function ProjectIdentityForm({ project }: { project: ProjectDetailDTO }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<IdentityForm>(() => identityFromProject(project));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = (key: keyof IdentityForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const resetForm = () => setForm(identityFromProject(project));

  const submitIdentity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          project: {
            name: form.name.trim(),
            location: form.location.trim(),
            ownerName: form.ownerName.trim(),
            companyName: form.companyName.trim(),
            status: form.status,
            startDate: form.startDate,
            cashFlowStartYear: Number(form.startYear),
            cashFlowStartMonth: Number(form.startMonth),
            cashFlowEndYear: Number(form.endYear),
            cashFlowEndMonth: Number(form.endMonth),
          },
        }),
      });

      toast('success', 'Master proyek berhasil disimpan.');
      router.refresh();
    } catch (caught) {
      setError(caught);
      toast('danger', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const anchorYear = Number(form.startYear);

  return (
    <Card>
      <CardHeader
        title="Identitas Proyek"
        description="Identitas proyek dan rentang periode Cash Flow."
        action={<Badge tone="indigo">Dapat diedit</Badge>}
      />
      <CardBody>
        <form onSubmit={submitIdentity} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nama Proyek" required error={fieldErrorMessage(error, 'name')}>
              <Input
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                required
              />
            </Field>
            <Field label="Status">
              <Select
                value={form.status}
                onChange={(event) => update('status', event.target.value)}
              >
                {Object.entries(PROJECT_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Lokasi" required error={fieldErrorMessage(error, 'location')}>
              <Input
                value={form.location}
                onChange={(event) => update('location', event.target.value)}
                required
              />
            </Field>
            <Field label="Nama Owner" required error={fieldErrorMessage(error, 'ownerName')}>
              <Input
                value={form.ownerName}
                onChange={(event) => update('ownerName', event.target.value)}
                required
              />
            </Field>
            <Field label="Perusahaan" error={fieldErrorMessage(error, 'companyName')}>
              <Input
                value={form.companyName}
                onChange={(event) => update('companyName', event.target.value)}
                placeholder="Nama perusahaan untuk sheet export BKK"
              />
            </Field>
            <Field label="Tanggal Mulai" required error={fieldErrorMessage(error, 'startDate')}>
              <Input
                type="date"
                value={form.startDate}
                onChange={(event) => update('startDate', event.target.value)}
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Periode Awal">
                <div className="flex gap-2">
                  <Select
                    value={form.startMonth}
                    onChange={(event) => update('startMonth', event.target.value)}
                  >
                    {MONTHS.map((month) => (
                      <option key={month} value={month}>
                        {monthName(month)}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={form.startYear}
                    onChange={(event) => update('startYear', event.target.value)}
                  >
                    {yearOptions(anchorYear).map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
              <Field label="Periode Akhir">
                <div className="flex gap-2">
                  <Select
                    value={form.endMonth}
                    onChange={(event) => update('endMonth', event.target.value)}
                  >
                    {MONTHS.map((month) => (
                      <option key={month} value={month}>
                        {monthName(month)}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={form.endYear}
                    onChange={(event) => update('endYear', event.target.value)}
                  >
                    {yearOptions(Number(form.endYear)).map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={resetForm}
              disabled={saving}
              leadingIcon={<RotateCcw aria-hidden className="size-4" />}
            >
              Reset
            </Button>
            <Button
              type="submit"
              loading={saving}
              leadingIcon={<Save aria-hidden className="size-4" />}
            >
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
