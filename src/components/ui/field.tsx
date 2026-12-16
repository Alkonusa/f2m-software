'use client';

import {
  cloneElement,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

import { cn } from '@/lib/cn';

function isFieldControl(type: unknown): boolean {
  return (
    type === Input ||
    type === Select ||
    type === Textarea ||
    type === 'input' ||
    type === 'select' ||
    type === 'textarea'
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const generatedId = useId();
  const directControl =
    isValidElement<{ id?: string }>(children) && isFieldControl(children.type)
      ? children
      : null;
  const controlId =
    htmlFor ?? (directControl ? (directControl.props.id ?? generatedId) : undefined);
  const control =
    directControl && controlId && !directControl.props.id
      ? cloneElement(directControl, { id: controlId })
      : children;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={controlId} className="text-sm font-medium text-slate-800">
        {label}
        {required ? <span className="ml-0.5 text-rose-600">*</span> : null}
      </label>
      {control}
      {error ? (
        <p className="text-xs font-semibold text-rose-700">{error}</p>
      ) : hint ? (
        <p className="text-xs leading-relaxed text-slate-600">{hint}</p>
      ) : null}
    </div>
  );
}

const CONTROL_CLASS =
  'min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-600';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL_CLASS, className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(CONTROL_CLASS, 'cursor-pointer pr-8', className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(CONTROL_CLASS, 'min-h-20 resize-y', className)} {...props} />;
}
