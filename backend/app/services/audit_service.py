"""
Audit Service
Provides immutable audit trail logging for administrative and high-impact operational events.
"""
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from backend.app.models.audit_log import AuditLog
from backend.app.models.user import User


class AuditService:
    @staticmethod
    def log(
        db: Session,
        action: str,
        entity_type: str,
        entity_id: str,
        user_id: Optional[int] = None,
        old_values: Optional[Dict[str, Any]] = None,
        new_values: Optional[Dict[str, Any]] = None,
    ) -> AuditLog:
        """
        Record an immutable audit log entry.
        """
        old_json = json.dumps(old_values, default=str) if old_values else None
        new_json = json.dumps(new_values, default=str) if new_values else None

        entry = AuditLog(
            user_id=user_id,
            action=action.upper(),
            entity_type=entity_type.upper(),
            entity_id=str(entity_id),
            old_values=old_json,
            new_values=new_json,
            created_at=datetime.now(timezone.utc),
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)
        return entry

    @staticmethod
    def get_logs(
        db: Session,
        action: Optional[str] = None,
        entity_type: Optional[str] = None,
        user_id: Optional[int] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[AuditLog]:
        """
        Retrieve audit logs with optional filtering.
        """
        query = db.query(AuditLog)
        if action:
            query = query.filter(AuditLog.action == action.upper())
        if entity_type:
            query = query.filter(AuditLog.entity_type == entity_type.upper())
        if user_id:
            query = query.filter(AuditLog.user_id == user_id)

        return query.order_by(AuditLog.created_at.desc()).offset(skip).limit(limit).all()
