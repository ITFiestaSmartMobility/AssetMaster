import {
  CheckCircle2,
  Clock,
  PauseCircle,
  AlertTriangle,
  Archive,
  UserCheck,
  Building2,
} from 'lucide-react';

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  switch (status) {
    case 'Active':
    case 'In Stock':
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300 border border-emerald-500/25 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          {status}
        </span>
      );
    case 'Allocated':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-medium text-indigo-300 border border-indigo-500/30 whitespace-nowrap">
          <UserCheck className="w-3 h-3 shrink-0" />
          {status}
        </span>
      );
    case 'Site':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300 border border-sky-500/30 whitespace-nowrap">
          <Building2 className="w-3 h-3 shrink-0" />
          Client Site
        </span>
      );
    case 'User':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-medium text-indigo-300 border border-indigo-500/30 whitespace-nowrap">
          <UserCheck className="w-3 h-3 shrink-0" />
          Employee
        </span>
      );
    case 'In Maintenance':
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300 border border-amber-500/30 whitespace-nowrap">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          {status}
        </span>
      );
    case 'Scheduled':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300 border border-sky-500/30 whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" />
          {status}
        </span>
      );
    case 'Suspended':
    case 'Inactive':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-300 border border-rose-500/30 whitespace-nowrap">
          <PauseCircle className="w-3 h-3 shrink-0" />
          {status}
        </span>
      );
    case 'Retired':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-700/60 px-2 py-0.5 text-xs font-medium text-slate-300 border border-slate-600/50 whitespace-nowrap">
          <Archive className="w-3 h-3 shrink-0" />
          {status}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300 border border-slate-700 whitespace-nowrap">
          {status}
        </span>
      );
  }
}
