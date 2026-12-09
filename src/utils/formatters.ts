export function formatINR(amount: number | null | undefined): string {
  const safe = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getRoleBadgeClasses(role: string): string {
  switch (role) {
    case 'Super Admin':
      return 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30';
    case 'Admin':
      return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
    case 'IT Technician':
      return 'bg-amber-500/15 text-amber-300 border border-amber-500/30';
    default:
      return 'bg-slate-700/50 text-slate-300 border border-slate-600/50';
  }
}
