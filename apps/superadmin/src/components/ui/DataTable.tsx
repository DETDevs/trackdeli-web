import React, { useEffect, useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';

export interface Column<T> {
  header: React.ReactNode;
  accessor?: keyof T | ((row: T) => React.ReactNode);
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  pageSize?: number;
  emptyMessage?: string;
  isLoading?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  onRowClick,
  rowClassName,
  pageSize = 10,
  emptyMessage = 'No se encontraron resultados',
  isLoading = false,
}: DataTableProps<T>) {
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.ceil(data.length / pageSize) || 1;
  const safePage = currentPage > totalPages ? 1 : currentPage;

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const startIndex = (safePage - 1) * pageSize;
  const currentData = data.slice(startIndex, startIndex + pageSize);

  const handlePrevPage = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentPage > 1) setCurrentPage(currentPage - 1);
  };

  const handleNextPage = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentPage < totalPages) setCurrentPage(currentPage + 1);
  };

  return (
    <div className="bg-nx-surface rounded-xl border border-nx-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-nx-border bg-nx-surface-2/70">
              {columns.map((col, idx) => (
                <th
                  key={idx}
                  className={`py-3 px-4 text-xs font-semibold text-nx-ink-2 whitespace-nowrap ${
                    col.className || ''
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-nx-border text-sm text-nx-ink-2">
            {isLoading ? (
              <tr>
                <td colSpan={columns.length} className="py-12 text-center text-nx-ink-3">
                  <div className="inline-block animate-spin rounded-full h-5 w-5 border-2 border-nx-ink-3 border-t-transparent mb-2" />
                  <p className="text-xs">Cargando datos...</p>
                </td>
              </tr>
            ) : currentData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12 text-center text-nx-ink-3 text-sm">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              currentData.map((row) => {
                const extraRowClass = rowClassName ? rowClassName(row) : '';
                return (
                  <tr
                    key={keyExtractor(row)}
                    onClick={() => onRowClick && onRowClick(row)}
                    className={`transition-colors ${
                      onRowClick ? 'cursor-pointer hover:bg-nx-surface-2/80' : 'hover:bg-nx-surface-2/50'
                    } ${extraRowClass}`}
                  >
                    {columns.map((col, idx) => {
                      const content =
                        typeof col.accessor === 'function'
                          ? col.accessor(row)
                          : col.accessor
                          ? (row[col.accessor] as any)
                          : null;

                      return (
                        <td key={idx} className={`py-3 px-4 align-middle ${col.className || ''}`}>
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {data.length > pageSize && (
        <div className="py-3 px-4 border-t border-nx-border flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-nx-ink-2 bg-nx-surface">
          <span>
            Mostrando {startIndex + 1} a {Math.min(startIndex + pageSize, data.length)} de{' '}
            {data.length} registros
          </span>

          <div className="flex items-center gap-1">
            <button
              onClick={handlePrevPage}
              disabled={safePage === 1}
              className="p-1.5 rounded-lg border border-nx-border-strong text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <CaretLeft size={14} />
            </button>
            <span className="px-2 font-medium text-nx-ink">
              {safePage} / {totalPages}
            </span>
            <button
              onClick={handleNextPage}
              disabled={safePage === totalPages}
              className="p-1.5 rounded-lg border border-nx-border-strong text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <CaretRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
