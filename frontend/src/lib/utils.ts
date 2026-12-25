import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatRelativeRoleBadge(role: string): 'sky' | 'emerald' | 'amber' | 'slate' | 'violet' {
  switch (role) {
    case 'OWNER':
      return 'violet';
    case 'ADMIN':
      return 'sky';
    case 'ANALYST_N2':
      return 'emerald';
    case 'OPERATOR_N1':
      return 'amber';
    default:
      return 'slate';
  }
}
