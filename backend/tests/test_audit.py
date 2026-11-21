"""
Unit tests for Audit Service and Audit Log Endpoints
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.db.base import Base
from backend.app.models.user import User
from backend.app.services.audit_service import AuditService
from backend.app.api.v1.audit_logs import list_audit_logs


@pytest.fixture
def audit_db():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    admin = User(name="Audit Admin", email="admin@audit.com", password_hash="hash", role="ADMINISTRATOR")
    db.add(admin)
    db.commit()

    yield db, admin
    db.close()


def test_audit_service_logging(audit_db):
    db, admin = audit_db

    entry = AuditService.log(
        db=db,
        action="TEST_ACTION",
        entity_type="PRODUCT",
        entity_id="101",
        user_id=admin.id,
        old_values={"stock": 10},
        new_values={"stock": 25},
    )

    assert entry.id is not None
    assert entry.action == "TEST_ACTION"
    assert entry.entity_type == "PRODUCT"
    assert "10" in entry.old_values
    assert "25" in entry.new_values


def test_list_audit_logs_filter(audit_db):
    db, admin = audit_db

    AuditService.log(db, "ACTION_A", "USER", "1", admin.id)
    AuditService.log(db, "ACTION_B", "INVENTORY", "5", admin.id)

    logs_user = list_audit_logs(entity_type="USER", db=db, current_user=admin)
    assert len(logs_user) == 1
    assert logs_user[0].entity_type == "USER"

    logs_all = list_audit_logs(db=db, current_user=admin)
    assert len(logs_all) == 2
