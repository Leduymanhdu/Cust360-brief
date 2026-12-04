import type { InputHTMLAttributes, ReactNode } from "react";
import styles from "./Input.module.css";

export type InputValidationState = "default" | "error" | "success";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  errorMessage?: string;
  validationState?: InputValidationState;
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
}

/**
 * Trường nhập liệu dùng chung.
 * Hỗ trợ label, helper text, trạng thái validation (error/success),
 * và addon trái/phải.
 */
export function Input({
  label,
  helperText,
  errorMessage,
  validationState = "default",
  leftAddon,
  rightAddon,
  id,
  className,
  required,
  ...rest
}: InputProps) {
  const inputId = id ?? rest.name;
  const describedBy =
    helperText || errorMessage ? `${inputId}-help` : undefined;
  const state = errorMessage ? "error" : validationState;

  const wrapperClasses = [styles.wrapper, className ?? ""].filter(Boolean).join(" ");
  const fieldClasses = [
    styles.field,
    state === "error" ? styles.hasError : "",
    state === "success" ? styles.hasSuccess : "",
    leftAddon ? styles.hasLeftAddon : "",
    rightAddon ? styles.hasRightAddon : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={wrapperClasses}>
      {label ? (
        <label htmlFor={inputId} className={styles.label}>
          {label}
          {required ? <span className={styles.required}> *</span> : null}
        </label>
      ) : null}
      <div className={styles.fieldGroup}>
        {leftAddon ? <span className={styles.addon}>{leftAddon}</span> : null}
        <input
          id={inputId}
          className={fieldClasses}
          aria-invalid={state === "error" || undefined}
          aria-describedby={describedBy}
          required={required}
          {...rest}
        />
        {rightAddon ? <span className={styles.addon}>{rightAddon}</span> : null}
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

export default Input;
