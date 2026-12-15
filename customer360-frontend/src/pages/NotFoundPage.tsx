import { Link } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';

export function NotFoundPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <main className="workspace-section">
      <Alert variant="warning" title="Không tìm thấy trang (404)">
        Đường dẫn bạn truy cập không tồn tại hoặc đã thay đổi.
      </Alert>
      <div style={{ marginTop: '16px' }}>
        <Link to={isAuthenticated ? '/accounts' : '/login'} style={{ textDecoration: 'none' }}>
          <Button variant="primary">
            {isAuthenticated ? 'Quay về Tra cứu tài khoản' : 'Quay về Đăng nhập'}
          </Button>
        </Link>
      </div>
    </main>
  );
}

export default NotFoundPage;
