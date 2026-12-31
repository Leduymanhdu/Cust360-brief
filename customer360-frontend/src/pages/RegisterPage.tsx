import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { apiClient, ApiError } from '../services/apiClient';
import type { RegisterResponse } from '../types/api';
import styles from './LoginPage.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

function hasLetterAndDigit(value: string): boolean {
  return /\p{L}/u.test(value) && /\d/.test(value);
}

function validateForm(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedName = fullName.trim();
  const trimmedEmail = email.trim();

  if (!trimmedName) {
    errors.fullName = 'Vui lòng nhập họ và tên.';
  } else if (trimmedName.length > 255) {
    errors.fullName = 'Họ và tên không được vượt quá 255 ký tự.';
  }

  if (!trimmedEmail) {
    errors.email = 'Vui lòng nhập email.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Địa chỉ email không đúng định dạng.';
  }

  if (!password) {
    errors.password = 'Vui lòng nhập mật khẩu.';
  } else if (password.length < 8) {
    errors.password = 'Mật khẩu phải có ít nhất 8 ký tự.';
  } else if (password.length > 128) {
    errors.password = 'Mật khẩu không được vượt quá 128 ký tự.';
  } else if (!hasLetterAndDigit(password)) {
    errors.password = 'Mật khẩu phải bao gồm cả chữ cái và chữ số.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Vui lòng xác nhận mật khẩu.';
  } else if (password !== confirmPassword) {
    errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
  }

  return errors;
}

function classifyRegisterError(reason: unknown): {
  variant: 'error' | 'warning';
  message: string;
} {
  if (
    reason instanceof TypeError ||
    (reason instanceof Error && reason.message.includes('Failed to fetch'))
  ) {
    return {
      variant: 'warning',
      message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.',
    };
  }
  if (reason instanceof ApiError) {
    if (reason.status === 409) {
      return {
        variant: 'error',
        message: 'Email này đã được đăng ký. Vui lòng sử dụng email khác hoặc quay về đăng nhập.',
      };
    }
    if (reason.status === 400 || reason.status === 422) {
      return {
        variant: 'error',
        message: reason.message || 'Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại.',
      };
    }
    return {
      variant: 'error',
      message: reason.message || 'Đăng ký thất bại. Vui lòng thử lại.',
    };
  }
  return {
    variant: 'error',
    message: 'Đăng ký thất bại. Vui lòng thử lại.',
  };
}

export function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState<{
    variant: 'error' | 'warning';
    message: string;
  } | null>(null);
  const [created, setCreated] = useState<RegisterResponse | null>(null);

  const lengthOk = password.length >= 8 && password.length <= 128;
  const letterDigitOk = hasLetterAndDigit(password);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApiError(null);

    const errors = validateForm(fullName, email, password, confirmPassword);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setBusy(true);
    try {
      const response = await apiClient.register({
        full_name: fullName,
        email,
        password,
      });
      setCreated(response);
    } catch (reason) {
      setApiError(classifyRegisterError(reason));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    const onboardingStatus = created.onboarding_status ?? 'Chờ cấp quyền Account access';
    const hasAccountAccess = created.account_access_granted === true;

    return (
      <main className={styles.shell}>
        <section className={styles.card} aria-labelledby="register-success-title">
          <div className={styles.brand}>
            <span className={styles.brandMark}>360</span>
            <span className={styles.brandText}>
              <strong>Customer 360</strong>
              <small>Account briefing</small>
            </span>
          </div>

          <p className={styles.eyebrow}>ĐĂNG KÝ THÀNH CÔNG</p>
          <h1 id="register-success-title" className={styles.title}>
            Tài khoản đã được tạo
          </h1>

          <Alert variant="success" title="Chờ Admin cấp Account access">
            {created.message ||
              'Tài khoản của bạn đã được tạo thành công. Vui lòng chờ Quản trị viên (Admin) cấp quyền truy cập Account trước khi tra cứu hồ sơ khách hàng.'}
          </Alert>

          <dl className={styles.summaryCard}>
            <div className={styles.summaryItem}>
              <dt>Họ và tên</dt>
              <dd>{created.user.full_name}</dd>
            </div>
            <div className={styles.summaryItem}>
              <dt>Email</dt>
              <dd>{created.user.email}</dd>
            </div>
            <div className={styles.summaryItem}>
              <dt>Vai trò mặc định từ hệ thống</dt>
              <dd>
                <Badge variant="info">{created.user.role}</Badge>
              </dd>
            </div>
            <div className={styles.summaryItem}>
              <dt>Trạng thái onboarding</dt>
              <dd>
                <Badge variant={hasAccountAccess ? 'success' : 'warning'}>
                  {onboardingStatus}
                </Badge>
              </dd>
            </div>
            <div className={styles.summaryItem}>
              <dt>Quyền truy cập Account</dt>
              <dd>
                {hasAccountAccess
                  ? 'Đã được cấp bởi hệ thống'
                  : 'Chưa được cấp — cần Admin phê duyệt'}
              </dd>
            </div>
          </dl>

          <Link to="/login" style={{ textDecoration: 'none' }}>
            <Button variant="primary" size="lg" fullWidth>
              Quay về đăng nhập
            </Button>
          </Link>
        </section>
      </main>
    );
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
        <h1 className={styles.title}>Đăng ký</h1>
        <p className={styles.subtitle}>
          Tạo tài khoản mới để bắt đầu. Vai trò và quyền truy cập Account sẽ do Quản trị viên cấp.
        </p>

        {apiError ? (
          <Alert variant={apiError.variant} role="alert">
            {apiError.message}
          </Alert>
        ) : null}

        <div className={styles.fields}>
          <Input
            name="full_name"
            label="Họ và tên"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              if (fieldErrors.fullName) setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
            }}
            placeholder="Nguyễn Văn A"
            disabled={busy}
            errorMessage={fieldErrors.fullName}
          />
          <Input
            name="email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
            }}
            placeholder="name@company.com"
            disabled={busy}
            errorMessage={fieldErrors.email}
          />
          <Input
            name="password"
            label="Mật khẩu"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }}
            placeholder="Tối thiểu 8 ký tự (chữ và số)"
            disabled={busy}
            errorMessage={fieldErrors.password}
          />
          <ul className={styles.ruleList} aria-label="Quy tắc mật khẩu">
            <li className={lengthOk ? styles.ruleMet : undefined}>
              {lengthOk ? '✓' : '•'} Từ 8 đến 128 ký tự
            </li>
            <li className={letterDigitOk ? styles.ruleMet : undefined}>
              {letterDigitOk ? '✓' : '•'} Bao gồm ít nhất 1 chữ cái và 1 chữ số
            </li>
          </ul>
          <Input
            name="confirmPassword"
            label="Xác nhận mật khẩu"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (fieldErrors.confirmPassword) {
                setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
              }
            }}
            placeholder="Nhập lại mật khẩu"
            disabled={busy}
            errorMessage={fieldErrors.confirmPassword}
          />
        </div>

        <p className={styles.noticeNote}>
          Bạn không thể tự chọn vai trò (role) hoặc Account khi đăng ký. Sau khi tạo tài khoản,
          Quản trị viên (Admin) sẽ cấp quyền truy cập Account phù hợp.
        </p>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={busy}
        >
          Tạo tài khoản
        </Button>

        <p className={styles.authSwitch}>
          Đã có tài khoản?{' '}
          <Link to="/login" className={styles.authLink}>
            Quay về đăng nhập
          </Link>
        </p>
      </form>
    </main>
  );
}

export default RegisterPage;
