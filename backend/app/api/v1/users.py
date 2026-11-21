"""
User Management API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_active_admin, get_current_user, get_db
from backend.app.core.security import get_password_hash
from backend.app.models.user import User
from backend.app.schemas.user import UserCreate, UserResponse, UserUpdate
from backend.app.services.audit_service import AuditService

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("", response_model=List[UserResponse])
def list_users(
    search: Optional[str] = Query(None, description="Search by name or email"),
    role: Optional[str] = Query(None, description="Filter by role"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_active_admin),
) -> Any:
    """
    List user accounts with optional filtering (Admin only).
    """
    query = db.query(User)
    if isinstance(search, str) and search.strip():
        search_filter = f"%{search.strip().lower()}%"
        query = query.filter((User.name.ilike(search_filter)) | (User.email.ilike(search_filter)))
    if isinstance(role, str) and role.strip():
        query = query.filter(User.role == role.strip())
    if isinstance(is_active, bool):
        query = query.filter(User.is_active == is_active)

    actual_skip = skip if isinstance(skip, int) else 0
    actual_limit = limit if isinstance(limit, int) else 50
    return query.order_by(User.id.asc()).offset(actual_skip).limit(actual_limit).all()


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    user_in: UserCreate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_active_admin),
) -> Any:
    """
    Create a new user account (Admin only).
    """
    existing = db.query(User).filter(User.email == user_in.email.strip().lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email address already exists",
        )

    valid_roles = {"ADMINISTRATOR", "INVENTORY_MANAGER", "OPERATOR"}
    if user_in.role not in valid_roles:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid role. Allowed roles are: {', '.join(valid_roles)}",
        )

    user = User(
        name=user_in.name.strip(),
        email=user_in.email.strip().lower(),
        password_hash=get_password_hash(user_in.password),
        role=user_in.role,
        is_active=user_in.is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    AuditService.log(
        db=db,
        action="CREATE_USER",
        entity_type="USER",
        entity_id=str(user.id),
        user_id=current_admin.id,
        new_values={"name": user.name, "email": user.email, "role": user.role, "is_active": user.is_active},
    )
    return user


@router.get("/{user_id}", response_model=UserResponse)
def get_user_by_id(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Get user details by ID (Admin or Self).
    """
    if current_user.role != "ADMINISTRATOR" and current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to view other user profiles",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


@router.put("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    user_in: UserUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_active_admin),
) -> Any:
    """
    Update user profile, role, or password (Admin only).
    """
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user_in.email is not None and user_in.email.strip().lower() != user.email:
        existing = db.query(User).filter(User.email == user_in.email.strip().lower()).first()
        if existing and existing.id != user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A user with this email address already exists",
            )
        user.email = user_in.email.strip().lower()

    if user_in.name is not None:
        user.name = user_in.name.strip()

    if user_in.role is not None:
        valid_roles = {"ADMINISTRATOR", "INVENTORY_MANAGER", "OPERATOR"}
        if user_in.role not in valid_roles:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role. Allowed roles are: {', '.join(valid_roles)}",
            )
        # Prevent demoting the only active administrator
        if user.role == "ADMINISTRATOR" and user_in.role != "ADMINISTRATOR":
            active_admin_count = (
                db.query(User)
                .filter(User.role == "ADMINISTRATOR", User.is_active == True)
                .count()
            )
            if active_admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot demote the last remaining active Administrator",
                )
        user.role = user_in.role

    if user_in.is_active is not None:
        # Prevent deactivating the only active administrator
        if not user_in.is_active and user.role == "ADMINISTRATOR":
            active_admin_count = (
                db.query(User)
                .filter(User.role == "ADMINISTRATOR", User.is_active == True)
                .count()
            )
            if active_admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot deactivate the last remaining active Administrator",
                )
        user.is_active = user_in.is_active

    if user_in.password:
        if len(user_in.password) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must be at least 6 characters long",
            )
        user.password_hash = get_password_hash(user_in.password)

    db.commit()
    db.refresh(user)

    AuditService.log(
        db=db,
        action="UPDATE_USER",
        entity_type="USER",
        entity_id=str(user.id),
        user_id=current_admin.id,
        new_values={"name": user.name, "email": user.email, "role": user.role, "is_active": user.is_active},
    )
    return user


@router.delete("/{user_id}", response_model=UserResponse)
def deactivate_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_active_admin),
) -> Any:
    """
    Deactivate a user account (Admin only).
    """
    if current_admin.id == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot deactivate your own administrator account",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    user.is_active = False
    db.commit()
    db.refresh(user)

    AuditService.log(
        db=db,
        action="DEACTIVATE_USER",
        entity_type="USER",
        entity_id=str(user.id),
        user_id=current_admin.id,
        new_values={"name": user.name, "email": user.email, "is_active": False},
    )
    return user
