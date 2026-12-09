import type { ReactNode } from 'react';
import { Skeleton } from './Feedback';

export interface Column<T> {
  header: string;
  cell: (row: T, index: number) => ReactNode;
  className?: string;
  /** Hidden on phones, where the table keeps only what matters. */
  wide?: boolean;
}

/** One table markup for every list (attendance, roster, hand-ins): loading, empty and row-tint states built in. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  empty,
  rowClassName,
  caption,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  empty: ReactNode;
  rowClassName?: (row: T) => string;
  caption?: string;
}) {
  const hide = (c: Column<T>) => (c.wide ? 'hidden md:table-cell' : '');
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="border-y border-zinc-100 bg-zinc-50 text-zinc-600">
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className={`px-5 py-2 text-start font-medium ${hide(c)} ${c.className ?? ''}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row, i) => (
            <tr key={rowKey(row)} className={rowClassName?.(row) ?? ''}>
              {columns.map((c) => (
                <td key={c.header} className={`px-5 py-2.5 align-middle ${hide(c)} ${c.className ?? ''}`}>
                  {c.cell(row, i)}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-5">
                {loading ? <Skeleton className="py-6" /> : empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
