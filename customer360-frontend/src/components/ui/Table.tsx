import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Table.module.css";

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  render?: (row: T, index: number) => ReactNode;
  align?: "left" | "center" | "right";
  width?: string;
}

export interface TableProps<T> extends HTMLAttributes<HTMLDivElement> {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: (row: T, index: number) => string | number;
  emptyMessage?: ReactNode;
  loading?: boolean;
}

/**
 * Bảng dữ liệu dùng chung.
 * Cấu hình qua columns; hỗ trợ empty state, loading, và cuộn ngang.
 */
export function Table<T>({
  columns,
  data,
  rowKey,
  emptyMessage = "Không có dữ liệu.",
  loading = false,
  className,
  ...rest
}: TableProps<T>) {
  const classes = [styles.wrapper, className ?? ""].filter(Boolean).join(" ");

  return (
    <div className={classes} {...rest}>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={styles[col.align ?? "left"]}
                  style={col.width ? { width: col.width } : undefined}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} className={styles.cellCenter}>
                  <span className={styles.loadingText}>Đang tải dữ liệu…</span>
                </td>
              </tr>
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className={styles.cellCenter}>
                  <span className={styles.empty}>{emptyMessage}</span>
                </td>
              </tr>
            ) : (
              data.map((row, idx) => (
                <tr key={rowKey(row, idx)}>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={styles[col.align ?? "left"]}
                    >
                      {col.render ? col.render(row, idx) : (row as Record<string, ReactNode>)[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default Table;
