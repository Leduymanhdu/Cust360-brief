import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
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
  | "network"
  | "unknown";

export interface LoginPageProps {
  onLogin: (user: ApiUser, token: string) => void;
  /** Hiển thị thông báo phiên đăng nhập đã hết hạn (khi API trả 401). */
  sessionExpired?: boolean;
}

function classifyError(error: unknown): { kind: LoginErrorKind; message: string } {
  if (error instanceof TypeError || (error instanceof Error && error.message.includes("Failed to fetch"))) {
    return {
      kind: "network",
      message: "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.",
    };
  }
  if (error instanceof ApiError) {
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
  return { kind: "unknown", message: "Đăng nhập thất bại. Vui lòng thử lại." };
}

export function LoginPage({ onLogin, sessionExpired = false }: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ kind: LoginErrorKind; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response: LoginResponse = await apiClient.login(email, password);
      onLogin(response.user, response.access_token);
    } catch (reason) {
      setError(classifyError(reason));
    } finally {
      setBusy(false);
    }
  }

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
        <h1 className={styles.title}>Đăng nhập</h1>
        <p className={styles.subtitle}>
          Đăng nhập bằng email công ty để tra cứu hồ sơ khách hàng.
        </p>

        {sessionExpired && !error ? (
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
              error?.kind === "invalid_credentials" ? "" : undefined
            }
          />
          <Input
            name="password"
            label="Mật khẩu"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Nhập mật khẩu"
            disabled={busy}
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={busy}
          disabled={!email || !password}
        >
          Đăng nhập
        </Button>

        <p className={styles.authSwitch}>
          Chưa có tài khoản?{" "}
          <Link to="/register" className={styles.authLink}>
            Đăng ký
          </Link>
        </p>

        <p className={styles.hint}>
          Liên hệ quản trị viên nếu bạn quên mật khẩu hoặc tài khoản bị khóa.
        </p>
      </form>
    </main>
  );
}

export default LoginPage;
