import type { HTMLAttributes, ReactNode } from "react";
import { useI18n } from "../../i18n";
import styles from "./Alert.module.css";

export type AlertVariant = "info" | "success" | "warning" | "error";

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
  children?: ReactNode;
}

const ICON_BY_VARIANT: Record<AlertVariant, string> = {
  info: "ℹ",
  success: "✓",
  warning: "⚠",
  error: "✕",
};

/**
 * Thông báo dùng chung (info / success / warning / error).
 * Hỗ trợ tiêu đề, nội dung, và nút đóng.
 */
export function Alert({
  variant = "info",
  title,
  dismissible = false,
  onDismiss,
  className,
  children,
  role = "alert",
  ...rest
}: AlertProps) {
  const { t } = useI18n();
  const classes = [styles.alert, styles[variant], className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} role={role} {...rest}>
      <span className={styles.icon} aria-hidden="true">
        {ICON_BY_VARIANT[variant]}
      </span>
      <div className={styles.content}>
        {title ? <p className={styles.title}>{title}</p> : null}
        {children ? <div className={styles.body}>{children}</div> : null}
      </div>
      {dismissible && onDismiss ? (
        <button
          type="button"
          className={styles.close}
          onClick={onDismiss}
          aria-label={t('ui.closeAlert')}
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}

export default Alert;
