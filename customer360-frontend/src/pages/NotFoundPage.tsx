import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import styles from './NotFoundPage.module.css';

export function NotFoundPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <main className={`workspace-section ${styles.shell}`}>
      <section className={styles.card}>
        <span className={styles.badge}>LỖI 404</span>
        <h1 className={styles.title}>Không tìm thấy trang</h1>
        <p className={styles.message}>
          Đường dẫn bạn truy cập không tồn tại hoặc đã thay đổi.
        </p>
        <Link to={isAuthenticated ? '/accounts' : '/login'} className={styles.link}>
          <Button variant="primary">
            {isAuthenticated ? 'Quay về Tra cứu tài khoản' : 'Quay về Đăng nhập'}
          </Button>
        </Link>
      </section>
    </main>
  );
}

export default NotFoundPage;
