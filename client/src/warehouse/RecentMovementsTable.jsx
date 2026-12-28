import { ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight } from 'lucide-react';

const TYPE_BADGE = {
  INWARD: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OUTWARD: 'bg-blue-50 text-blue-700 border-blue-200',
  ALLOCATION_ISSUE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  TRANSFER: 'bg-amber-50 text-amber-700 border-amber-200',
  ADJUSTMENT: 'bg-slate-100 text-slate-700 border-slate-200',
};

const TYPE_LABEL = {
  INWARD: 'Material Inward',
  OUTWARD: 'Material Outward',
  ALLOCATION_ISSUE: 'Material Outward',
  TRANSFER: 'Stock Transfer',
  ADJUSTMENT: 'Adjustment',
};

export default function RecentMovementsTable({
  transactions = [],
  onOpenTransaction,
  onViewAll,
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Recent Material Movements</h2>
          <p className="text-[11px] text-slate-500">Latest inward, outward &amp; transfer ledger</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenTransaction?.('INWARD')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
          >
            <ArrowDownToLine size={11} /> Inward
          </button>
          <button
            type="button"
            onClick={() => onOpenTransaction?.('OUTWARD')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
          >
            <ArrowUpFromLine size={11} /> Outward
          </button>
          <button
            type="button"
            onClick={() => onOpenTransaction?.('TRANSFER')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#C8102E] hover:bg-[#A60D25] text-white text-[11px] font-semibold cursor-pointer"
          >
            <ArrowLeftRight size={11} /> Transfer
          </button>
          <button
            type="button"
            onClick={onViewAll}
            className="ml-1 text-[11px] font-semibold text-[#C8102E] hover:underline cursor-pointer"
          >
            View All
          </button>
        </div>
      </div>

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Date &amp; Time</th>
              <th className="py-2 px-2">Material</th>
              <th className="py-2 px-2">From → To</th>
              <th className="py-2 px-2 text-right">Qty</th>
              <th className="py-2 pl-2 text-right">Type</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  No material movements recorded yet.
                </td>
              </tr>
            ) : (
              transactions.slice(0, 8).map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50">
                  <td className="py-2 pr-2 text-slate-500 whitespace-nowrap">
                    {tx.createdAt
                      ? new Date(tx.createdAt).toLocaleString([], {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'}
                  </td>
                  <td className="py-2 px-2 font-semibold text-slate-900 truncate max-w-[160px]">
                    {tx.materialName}
                  </td>
                  <td className="py-2 px-2 text-slate-600 truncate max-w-[180px]">
                    {tx.fromLocation} → {tx.toLocation}
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-slate-900 tabular-nums">
                    {Number(tx.quantity).toLocaleString()} {tx.unit}
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        TYPE_BADGE[tx.transactionType] || TYPE_BADGE.ADJUSTMENT
                      }`}
                    >
                      {TYPE_LABEL[tx.transactionType] || tx.transactionType}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
