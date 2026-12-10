"""Xác thực Bearer và phân quyền theo vai trò/phạm vi tài khoản từ database."""

from typing import Any
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import UserRole, UserSummary
from app.services.jwt_service import decode_access_token
from app.services.user_service import get_user_account_ids, get_user_by_id

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="BearerAuth",
    description="Use the JWT access token returned by POST /api/v1/auth/login.",
)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Xác thực JWT Bearer và kiểm tra người dùng còn tồn tại, đang hoạt động.

    Trả về context xác thực gồm:
    - ``user``: thông tin người dùng;
    - ``account_ids``: các tài khoản người dùng được phép truy cập;
    - ``db_user``: entity người dùng trong database.
    """
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    payload = decode_access_token(token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token is invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token claims missing subject identifier.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Không chỉ tin JWT; phải kiểm tra trạng thái người dùng hiện tại trong database.
    user = get_user_by_id(db, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or disabled.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Lấy lại phạm vi tài khoản từ database để tránh dùng dữ liệu quyền đã cũ.
    account_ids = get_user_account_ids(db, user.id, user.role)

    user_summary = UserSummary(
        id=user.id,
        email=user.email,
        role=UserRole(user.role),
        full_name=user.full_name,
    )

    return {
        "user": user_summary,
        "account_ids": account_ids,
        "db_user": user,
    }


def require_role(*allowed_roles: UserRole):
    """Tạo dependency kiểm tra vai trò theo mô hình RBAC."""
    def _role_checker(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        user_role = user["user"].role
        if user_role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access forbidden: required role in {[r.value for r in allowed_roles]}, but user has role '{user_role.value}'.",
            )
        return user
    return _role_checker


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Dependency yêu cầu người dùng có vai trò ADMIN."""
    if user["user"].role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required.",
        )
    return user


def check_account_access(user: dict[str, Any], account_id: UUID) -> None:
    """Kiểm tra quyền truy cập theo phạm vi tài khoản.

    ADMIN được truy cập tất cả tài khoản. Người dùng khác chỉ truy cập các
    tài khoản có grant trong bảng user_account_access.
    """
    if user["user"].role == UserRole.ADMIN:
        return
    if account_id not in user["account_ids"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this account.",
        )
