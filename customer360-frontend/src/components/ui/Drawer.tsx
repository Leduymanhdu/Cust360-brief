import { useEffect } from "react";
import type { ReactNode } from "react";
import styles from "./Drawer.module.css";

export type DrawerPosition = "right" | "left";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  position?: DrawerPosition;
  width?: string;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
}

/**
 * Bảng điều khiển trượt (drawer) dùng chung.
 * Mặc định trượt từ bên phải. Tự khoá scroll body, đóng bằng Escape.
 */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
  position = "right",
  width = "420px",
  closeOnOverlayClick = true,
  closeOnEscape = true,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (event: KeyboardEvent) => {
      if (closeOnEscape && event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose, closeOnEscape]);

  if (!open) return null;

  return (
    <div
      className={styles.overlay}
      onClick={(event) => {
        if (closeOnOverlayClick && event.target === event.currentTarget) {
          onClose();
        }
      }}
      role="presentation"
    >
      <aside
        className={`${styles.drawer} ${styles[position]}`}
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
      >
        {title ? (
          <div className={styles.header}>
            <h2 className={styles.title}>{title}</h2>
            <button
              type="button"
              className={styles.close}
              onClick={onClose}
              aria-label="Đóng"
            >
              ✕
            </button>
          </div>
        ) : null}
        <div className={styles.body}>{children}</div>
        {footer ? <div className={styles.footer}>{footer}</div> : null}
      </aside>
    </div>
  );
}

export default Drawer;
