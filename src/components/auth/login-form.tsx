'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useState, type FormEvent } from 'react';

import { demoLoginAction, type DemoLoginResult } from '@/app/login/actions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import type { DemoAccount } from '@/lib/demo-accounts';
import { apiRequest, errorMessage } from '@/lib/api';
import { resolveLandingPath } from '@/lib/navigation';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/roles';

export type { DemoAccount };

const INITIAL_DEMO_LOGIN_STATE: DemoLoginResult = { error: null };

/**
 * Tombol masuk cepat berbasis `<form action>` Server Action: tetap berfungsi
 * sebelum React selesai hidrasi dan saat JavaScript dinonaktifkan, tanpa
 * pernah menaruh kredensial pada URL.
 */
function DemoAccountForm({
  account,
  nextPath,
}: {
  account: DemoAccount;
  nextPath: string;
}) {
  const [state, formAction, pending] = useActionState(demoLoginAction, INITIAL_DEMO_LOGIN_STATE);

  return (
    <form action={formAction}>
      <input type="hidden" name="role" value={account.role} />
      <input type="hidden" name="next" value={nextPath} />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
          pending
            ? 'border-indigo-300 bg-indigo-50'
            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
        }`}
      >
        <span className="min-w-0">
          <span className="block font-semibold text-slate-800">{ROLE_LABELS[account.role]}</span>
          <span className="block truncate font-mono text-[11px] text-slate-500">
            {account.username}
          </span>
        </span>
        <span className="shrink-0 text-[10px] text-slate-500">
          {pending
            ? 'Memproses…'
            : `${ROLE_DESCRIPTIONS[account.role].split(' ').slice(0, 4).join(' ')}…`}
        </span>
      </button>
      {state.error ? (
        <p className="mt-1 px-1 text-[10px] font-medium text-rose-600">{state.error}</p>
      ) : null}
    </form>
  );
}

export function LoginForm({
  demoAccounts,
  quickFillEnabled,
  nextPath,
  initialError = null,
}: {
  demoAccounts: readonly DemoAccount[];
  quickFillEnabled: boolean;
  nextPath: string;
  initialError?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [forgotOpen, setForgotOpen] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await apiRequest<{ user: { role: string } }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });

      router.replace(resolveLandingPath(result.user.role, nextPath));
      router.refresh();
    } catch (caught) {
      const message = errorMessage(caught);
      setError(message);
      toast('danger', message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <form
        onSubmit={submit}
        // Fallback tanpa JavaScript: kredensial dikirim lewat body POST, tidak
        // pernah lewat query string, lalu route mengarahkan kembali ke aplikasi.
        method="post"
        action="/api/auth/login"
        className="space-y-4"
      >
        <input type="hidden" name="next" value={nextPath} />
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
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              aria-pressed={showPassword}
              title={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-500 transition hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
            </button>
          </div>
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
              Masuk Cepat Akun Demo
            </p>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
              mode development
            </span>
          </div>
          <div className="grid gap-1.5">
            {demoAccounts.map((account) => (
              <DemoAccountForm key={account.username} account={account} nextPath={nextPath} />
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Klik salah satu role untuk langsung masuk sebagai akun demo. Kredensial tidak pernah
            dikirim melalui URL.
          </p>
        </div>
      ) : null}
    </div>
  );
}
