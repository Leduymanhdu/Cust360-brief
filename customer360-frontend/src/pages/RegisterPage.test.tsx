import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { apiClient, ApiError } from '../services/apiClient';
import type { RegisterResponse } from '../types/api';

function renderAuth(initialEntry = '/register') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<LoginPage onLogin={vi.fn()} />} />
        <Route path="/register" element={<RegisterPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const CREATED_RESPONSE: RegisterResponse = {
  access_token: 'jwt-new-user',
  token_type: 'Bearer',
  expires_in: 900,
  user: {
    id: 'u-new-1',
    email: 'new.user@company.com',
    role: 'SALES',
    full_name: 'Nguyen Van B',
  },
};

describe('RegisterPage flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('navigates from LoginPage "Đăng ký" link to /register without role or account selectors', async () => {
    const user = userEvent.setup();
    renderAuth('/login');

    const registerLink = screen.getByRole('link', { name: 'Đăng ký' });
    expect(registerLink).toHaveAttribute('href', '/register');
    await user.click(registerLink);

    expect(await screen.findByRole('heading', { name: 'Đăng ký' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Họ và tên/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mật khẩu/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Xác nhận mật khẩu/i)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Role|Vai trò/i)).not.toBeInTheDocument();
  });

  it('validates required fields, email format, password strength, and confirmation without calling API', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(apiClient, 'register');
    renderAuth();

    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    expect(screen.getByText('Vui lòng nhập họ và tên.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập email.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng xác nhận mật khẩu.')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/^Email/i), 'not-an-email');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'onlyletters');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'different');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(screen.getByText('Địa chỉ email không đúng định dạng.')).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu phải bao gồm cả chữ cái và chữ số.')).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu xác nhận không khớp.')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('registers successfully, shows onboarding status waiting for Admin access, and links back to login', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(apiClient, 'register').mockResolvedValue(CREATED_RESPONSE);
    renderAuth();

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/^Email/i), 'new.user@company.com');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'SecurePass123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'SecurePass123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({
        full_name: 'Nguyen Van B',
        email: 'new.user@company.com',
        password: 'SecurePass123',
      });
    });

    expect(await screen.findByRole('heading', { name: 'Tài khoản đã được tạo' })).toBeInTheDocument();
    expect(screen.getByText('Nguyen Van B')).toBeInTheDocument();
    expect(screen.getByText('new.user@company.com')).toBeInTheDocument();
    expect(screen.getByText('SALES')).toBeInTheDocument();
    expect(screen.getByText(/Chờ cấp quyền Account access/i)).toBeInTheDocument();
    expect(screen.getByText(/Chưa được cấp — cần Admin phê duyệt/i)).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: 'Quay về đăng nhập' });
    expect(backLink).toHaveAttribute('href', '/login');
  });

  it('displays duplicate email error on HTTP 409', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'register').mockRejectedValue(
      new ApiError('Email is already registered.', 409),
    );
    renderAuth();

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/^Email/i), 'existing@company.com');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'SecurePass123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'SecurePass123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Email này đã được đăng ký/i);
    });
  });

  it('displays backend validation error on HTTP 422', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'register').mockRejectedValue(
      new ApiError('Value error, password must contain at least one letter and one digit', 422),
    );
    renderAuth();

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/^Email/i), 'new.user@company.com');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'SecurePass123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'SecurePass123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/password must contain at least one letter/i);
    });
  });

  it('displays network error message when fetch fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'register').mockRejectedValue(new TypeError('Failed to fetch'));
    renderAuth();

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/^Email/i), 'new.user@company.com');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'SecurePass123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'SecurePass123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Không thể kết nối đến máy chủ/i);
    });
  });
});
