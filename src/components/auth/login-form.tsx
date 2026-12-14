'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { apiRequest, errorMessage } from '@/lib/api';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type Role } from '@/lib/roles';

export interface DemoAccount {
  username: string;
  role: Role;
  name: string;
}

const DEMO_PASSWORD = 'f2m12345';

export function LoginForm({
  demoAccounts,
  quickFillEnabled,
  nextPath,
}: {
  demoAccounts: DemoAccount[];
  quickFillEnabled: boolean;
  nextPath: string;
}) {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDemo, setActiveDemo] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });

      router.replace(nextPath);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setLoading(false);
    }
  };

  const fillDemo = (account: DemoAccount) => {
    setUsername(account.username);
    setPassword(DEMO_PASSWORD);
    setError(null);
    setActiveDemo(account.username);
  };

  return (
    <div className="w-full">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Username" htmlFor="username" required>
          <Input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="mis. admin"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
        </Field>

        <Field label="Password" htmlFor="password" required>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </Field>

        <div className="-mt-1 flex justify-end">
          <button
            type="button"
            onClick={() => setForgotOpen((current) => !current)}
            aria-expanded={forgotOpen}
            className="rounded text-[11px] font-medium text-indigo-600 transition hover:text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            Lupa Password?
          </button>
        </div>

        {forgotOpen ? (
          <Alert tone="info" title="Lupa Password?">
            Untuk alasan keamanan, reset password hanya dapat dilakukan oleh Admin. Hubungi Admin
            F2M untuk meminta <span className="font-semibold">password sementara</span>, lalu ganti
            password Anda melalui menu <span className="font-semibold">Ganti Password</span> di
            header setelah login.
          </Alert>
        ) : null}

        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Masuk ke Workspace
        </Button>
      </form>

      {quickFillEnabled ? (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Quick Fill Akun Demo
            </p>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
              mode development
            </span>
          </div>
          <div className="grid gap-1.5">
            {demoAccounts.map((account) => (
              <button
                key={account.username}
                type="button"
                onClick={() => fillDemo(account)}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                  activeDemo === account.username
                    ? 'border-indigo-300 bg-indigo-50'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-800">
                    {ROLE_LABELS[account.role]}
                  </span>
                  <span className="block truncate font-mono text-[11px] text-slate-500">
                    {account.username}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-slate-500">
                  {ROLE_DESCRIPTIONS[account.role].split(' ').slice(0, 4).join(' ')}…
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Klik salah satu role untuk mengisi username dan password otomatis (password:{' '}
            <span className="font-mono">{DEMO_PASSWORD}</span>).
          </p>
        </div>
      ) : null}
    </div>
  );
}
