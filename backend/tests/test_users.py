"""
Unit tests for User Management endpoints and role-based permissions.
"""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.core.security import get_password_hash
from backend.app.db.base import Base
from backend.app.models.user import User
from backend.app.schemas.user import UserCreate, UserUpdate
from backend.app.api.v1.users import (
    list_users,
    create_user,
    get_user_by_id,
    update_user,
    deactivate_user,
)


@pytest.fixture
def user_test_db():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSession()

    admin = User(
        name="Admin User",
        email="admin@example.com",
        password_hash=get_password_hash("admin123"),
        role="ADMINISTRATOR",
        is_active=True,
    )
    operator = User(
        name="Operator John",
        email="operator@example.com",
        password_hash=get_password_hash("operator123"),
        role="OPERATOR",
        is_active=True,
    )
    db.add_all([admin, operator])
    db.commit()

    yield db, admin, operator
    db.close()


def test_list_users(user_test_db):
    db, admin, _ = user_test_db
    users = list_users(db=db, current_admin=admin)
    assert len(users) == 2
    assert any(u.email == "admin@example.com" for u in users)
    assert any(u.email == "operator@example.com" for u in users)


def test_list_users_filter_role(user_test_db):
    db, admin, _ = user_test_db
    operators = list_users(role="OPERATOR", db=db, current_admin=admin)
    assert len(operators) == 1
    assert operators[0].email == "operator@example.com"


def test_create_user_success(user_test_db):
    db, admin, _ = user_test_db
    new_user_in = UserCreate(
        name="Manager Jane",
        email="manager@example.com",
        password="secretpassword",
        role="INVENTORY_MANAGER",
        is_active=True,
    )
    created = create_user(user_in=new_user_in, db=db, current_admin=admin)
    assert created.id is not None
    assert created.name == "Manager Jane"
    assert created.email == "manager@example.com"
    assert created.role == "INVENTORY_MANAGER"


def test_create_user_duplicate_email(user_test_db):
    db, admin, _ = user_test_db
    duplicate_in = UserCreate(
        name="Copycat",
        email="admin@example.com",
        password="anotherpassword",
        role="OPERATOR",
        is_active=True,
    )
    with pytest.raises(HTTPException) as exc_info:
        create_user(user_in=duplicate_in, db=db, current_admin=admin)
    assert exc_info.value.status_code == 400
    assert "already exists" in exc_info.value.detail


def test_create_user_invalid_role(user_test_db):
    db, admin, _ = user_test_db
    invalid_role_in = UserCreate(
        name="Hacker",
        email="hacker@example.com",
        password="hackerpassword",
        role="SUPER_GOD_ROLE",
        is_active=True,
    )
    with pytest.raises(HTTPException) as exc_info:
        create_user(user_in=invalid_role_in, db=db, current_admin=admin)
    assert exc_info.value.status_code == 400
    assert "Invalid role" in exc_info.value.detail


def test_update_user_name_and_role(user_test_db):
    db, admin, operator = user_test_db
    update_data = UserUpdate(name="Lead Operator John", role="INVENTORY_MANAGER")
    updated = update_user(user_id=operator.id, user_in=update_data, db=db, current_admin=admin)
    assert updated.name == "Lead Operator John"
    assert updated.role == "INVENTORY_MANAGER"


def test_prevent_demoting_last_admin(user_test_db):
    db, admin, _ = user_test_db
    update_data = UserUpdate(role="OPERATOR")
    with pytest.raises(HTTPException) as exc_info:
        update_user(user_id=admin.id, user_in=update_data, db=db, current_admin=admin)
    assert exc_info.value.status_code == 400
    assert "last remaining active Administrator" in exc_info.value.detail


def test_prevent_deactivating_last_admin(user_test_db):
    db, admin, _ = user_test_db
    with pytest.raises(HTTPException) as exc_info:
        deactivate_user(user_id=admin.id, db=db, current_admin=admin)
    assert exc_info.value.status_code == 400
    assert "Cannot deactivate your own" in exc_info.value.detail


def test_deactivate_operator(user_test_db):
    db, admin, operator = user_test_db
    deactivated = deactivate_user(user_id=operator.id, db=db, current_admin=admin)
    assert deactivated.is_active is False
