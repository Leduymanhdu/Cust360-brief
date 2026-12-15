import { useState, type FormEvent } from "react";
import { apiClient, ApiError } from "../services/apiClient";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Alert";
import type { ApiUser, LoginResponse } from "../types/api";
import styles from "./LoginPage.module.css";

export type LoginErrorKind =
  | "invalid_credentials"
  | "account_locked"
  | "account_inactive"
  | "email_taken"
  | "network"
  | "unknown";

export interface LoginPageProps {
  onLogin: (user: ApiUser, token: string) => void;
  /** Hiển thị thông báo phiên đăng nhập đã hết hạn (khi API trả 401). */
  sessionExpired?: boolean;
}

type Mode = "login" | "register";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function classifyError(error: unknown, mode: Mode): { kind: LoginErrorKind; message: string } {
  if (error instanceof TypeError || (error instanceof Error && error.message.includes("Failed to fetch"))) {
    return {
      kind: "network",
      message: "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.",
    };
  }
  if (error instanceof ApiError) {
    if (mode === "register") {
      if (error.status === 409) {
        return {
          kind: "email_taken",
          message: "Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.",
        };
      }
      if (error.status === 422) {
        return { kind: "unknown", message: "Thông tin đăng ký không hợp lệ. Vui lòng kiểm tra lại." };
      }
      return { kind: "unknown", message: error.message };
    }
    switch (error.status) {
      case 401: {
        const detail = error.message.toLowerCase();
        if (detail.includes("inactive") || detail.includes("disabled")) {
          return { kind: "account_inactive", message: error.message };
        }
        return { kind: "invalid_credentials", message: "Email hoặc mật khẩu không chính xác." };
      }
      case 423:
        return { kind: "account_locked", message: error.message };
      default:
        return { kind: "unknown", message: error.message };
    }
  }
  return {
    kind: "unknown",
    message: mode === "register" ? "Đăng ký thất bại. Vui lòng thử lại." : "Đăng nhập thất bại. Vui lòng thử lại.",
  };
}

export function LoginPage({ onLogin, sessionExpired = false }: LoginPageProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ kind: LoginErrorKind; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isRegister = mode === "register";

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setFieldErrors({});
    setPassword("");
    setConfirmPassword("");
  }

  function validateRegister(): boolean {
    const next: Record<string, string> = {};
    if (!fullName.trim()) next.fullName = "Vui lòng nhập họ và tên.";

    const trimmedEmail = email.trim();
    if (!trimmedEmail) next.email = "Vui lòng nhập email.";
    else if (!EMAIL_PATTERN.test(trimmedEmail)) next.email = "Email không hợp lệ.";

    if (password.length < 8) next.password = "Mật khẩu tối thiểu 8 ký tự.";
    else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      next.password = "Mật khẩu cần có cả chữ và số.";
    }

    if (confirmPassword !== password) next.confirmPassword = "Mật khẩu xác nhận không khớp.";

    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isRegister && !validateRegister()) return;

    setBusy(true);
    try {
      const response: LoginResponse = isRegister
        ? await apiClient.register(fullName, email, password)
        : await apiClient.login(email, password);
      onLogin(response.user, response.access_token);
    } catch (reason) {
      setError(classifyError(reason, mode));
    } finally {
      setBusy(false);
    }
  }

  const submitDisabled = isRegister
    ? !fullName.trim() || !email.trim() || !password || !confirmPassword
    : !email || !password;

  return (
    <main className={styles.shell}>
      <form className={styles.card} onSubmit={submit} noValidate>
        <div className={styles.brand}>
          <span className={styles.brandMark}>360</span>
          <span className={styles.brandText}>
            <strong>Customer 360</strong>
            <small>Account briefing</small>
          </span>
        </div>

        <p className={styles.eyebrow}>CUSTOMER 360</p>
        <h1 className={styles.title}>{isRegister ? "Đăng ký" : "Đăng nhập"}</h1>
        <p className={styles.subtitle}>
          {isRegister
            ? "Tạo tài khoản mới bằng email công ty để bắt đầu tra cứu hồ sơ khách hàng."
            : "Đăng nhập bằng email công ty để tra cứu hồ sơ khách hàng."}
        </p>

        {sessionExpired && !error && !isRegister ? (
          <Alert variant="warning" title="Phiên đăng nhập đã hết hạn">
            Vui lòng đăng nhập lại để tiếp tục.
          </Alert>
        ) : null}

        {error ? (
          <Alert
            variant={
              error.kind === "account_locked"
                ? "error"
                : error.kind === "network"
                  ? "warning"
                  : "error"
            }
            role="alert"
          >
            {error.message}
          </Alert>
        ) : null}

        <div className={styles.fields}>
          {isRegister ? (
            <Input
              name="full_name"
              label="Họ và tên"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Nguyen Van A"
              disabled={busy}
              errorMessage={fieldErrors.fullName}
            />
          ) : null}

          <Input
            name="email"
            label="Email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@company.com"
            disabled={busy}
            errorMessage={
              fieldErrors.email ?? (error?.kind === "invalid_credentials" ? "" : undefined)
            }
          />

          <Input
            name="password"
            label="Mật khẩu"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={isRegister ? "Tạo mật khẩu" : "Nhập mật khẩu"}
            disabled={busy}
            errorMessage={fieldErrors.password}
            helperText={isRegister ? "Tối thiểu 8 ký tự, gồm cả chữ và số." : undefined}
          />

          {isRegister ? (
            <Input
              name="confirm_password"
              label="Xác nhận mật khẩu"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Nhập lại mật khẩu"
              disabled={busy}
              errorMessage={fieldErrors.confirmPassword}
            />
          ) : null}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={busy}
          disabled={submitDisabled}
        >
          {isRegister ? "Đăng ký" : "Đăng nhập"}
        </Button>

        <p className={styles.hint}>
          {isRegister ? (
            <>
              Đã có tài khoản?{" "}
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => switchMode("login")}
                disabled={busy}
              >
                Đăng nhập
              </button>
            </>
          ) : (
            <>
              Chưa có tài khoản?{" "}
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => switchMode("register")}
                disabled={busy}
              >
                Đăng ký ngay
              </button>
            </>
          )}
        </p>

        {!isRegister ? (
          <p className={styles.hint}>
            Liên hệ quản trị viên nếu bạn quên mật khẩu hoặc tài khoản bị khóa.
          </p>
        ) : null}
      </form>
    </main>
  );
}

export default LoginPage;
