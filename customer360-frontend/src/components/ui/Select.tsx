import type { SelectHTMLAttributes } from "react";
import styles from "./Select.module.css";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  label?: string;
  helperText?: string;
  errorMessage?: string;
  options: SelectOption[];
  placeholder?: string;
}

/**
 * Dropdown chọn dùng chung.
 * Hỗ trợ label, helper text, trạng thái lỗi, và placeholder.
 */
export function Select({
  label,
  helperText,
  errorMessage,
  options,
  placeholder,
  id,
  className,
  required,
  ...rest
}: SelectProps) {
  const selectId = id ?? rest.name;
  const describedBy = helperText || errorMessage ? `${selectId}-help` : undefined;
  const fieldClasses = [
    styles.field,
    errorMessage ? styles.hasError : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.wrapper}>
      {label ? (
        <label htmlFor={selectId} className={styles.label}>
          {label}
          {required ? <span className={styles.required}> *</span> : null}
        </label>
      ) : null}
      <div className={styles.fieldGroup}>
        <select
          id={selectId}
          className={fieldClasses}
          aria-invalid={!!errorMessage || undefined}
          aria-describedby={describedBy}
          required={required}
          {...rest}
        >
          {placeholder ? (
            <option value="" disabled>
              {placeholder}
            </option>
          ) : null}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className={styles.chevron} aria-hidden="true">
          ▾
        </span>
      </div>
      {errorMessage ? (
        <p id={describedBy} className={styles.error} role="alert">
          {errorMessage}
        </p>
      ) : helperText ? (
        <p id={describedBy} className={styles.helper}>
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

export default Select;
