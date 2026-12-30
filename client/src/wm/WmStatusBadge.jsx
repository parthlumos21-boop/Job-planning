const STYLES = {
  Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Received: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Returned: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Balanced: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Fully Used': 'bg-slate-100 text-slate-700 border-slate-300',
  'In Transit': 'bg-amber-50 text-amber-800 border-amber-200',
  'Partially Received': 'bg-sky-50 text-sky-700 border-sky-200',
  'Partially Used': 'bg-amber-50 text-amber-800 border-amber-200',
  'Return Pending': 'bg-amber-50 text-amber-800 border-amber-200',
  Verified: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Reserved: 'bg-blue-50 text-blue-700 border-blue-200',
  'Low Stock': 'bg-rose-50 text-rose-700 border-rose-200',
  'Check Difference': 'bg-rose-50 text-rose-700 border-rose-200',
  OUT_OF_STOCK: 'bg-rose-100 text-rose-800 border-rose-300',
  LOW: 'bg-amber-50 text-amber-800 border-amber-200',
};

export default function WmStatusBadge({ status }) {
  const label = status === 'OUT_OF_STOCK' ? 'Out of Stock' : status || '—';
  const cls = STYLES[status] || 'bg-slate-50 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${cls}`}>
      {label}
    </span>
  );
}
