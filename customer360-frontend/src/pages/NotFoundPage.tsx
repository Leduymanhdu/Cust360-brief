import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';

export function NotFoundPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <main
      className="workspace-section"
      style={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}
    >
      <section
        style={{
          width: 'min(520px, 100%)',
          padding: 'var(--space-8)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-xl)',
          background: 'var(--color-surface)',
          boxShadow: 'var(--shadow-sm)',
          textAlign: 'center',
          display: 'grid',
          gap: 'var(--space-3)',
          justifyItems: 'center',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            padding: '4px 12px',
            borderRadius: 'var(--radius-pill)',
            background: 'var(--color-warning-bg)',
            color: 'var(--color-warning)',
            border: '1px solid var(--color-warning-border)',
            fontSize: 'var(--font-size-xs)',
            fontWeight: 700,
            letterSpacing: '0.06em',
          }}
        >
          LỖI 404
        </span>
        <h1
          style={{
            margin: 0,
            color: 'var(--color-text-strong)',
            fontSize: 'var(--font-size-2xl)',
            fontWeight: 800,
            letterSpacing: '-0.025em',
          }}
        >
          Không tìm thấy trang
        </h1>
        <p
          style={{
            margin: 0,
            color: 'var(--color-text-muted)',
            lineHeight: 'var(--line-height-base)',
          }}
        >
          Đường dẫn bạn truy cập không tồn tại hoặc đã thay đổi.
        </p>
        <Link
          to={isAuthenticated ? '/accounts' : '/login'}
          style={{ textDecoration: 'none', marginTop: 'var(--space-2)' }}
        >
          <Button variant="primary">
            {isAuthenticated ? 'Quay về Tra cứu tài khoản' : 'Quay về Đăng nhập'}
          </Button>
        </Link>
      </section>
    </main>
  );
}

export default NotFoundPage;
