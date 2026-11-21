"""
Audit Log API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_active_manager_or_admin, get_db
from backend.app.models.user import User
from backend.app.schemas.audit_log import AuditLogResponse
from backend.app.services.audit_service import AuditService

router = APIRouter(prefix="/audit-logs", tags=["Audit Logs"])


@router.get("", response_model=List[AuditLogResponse])
def list_audit_logs(
    action: Optional[str] = Query(None, description="Filter by action type"),
    entity_type: Optional[str] = Query(None, description="Filter by entity type"),
    user_id: Optional[int] = Query(None, description="Filter by user ID"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    """
    List audit trail entries with filtering (Manager / Admin only).
    """
    actual_action = action if isinstance(action, str) and action.strip() else None
    actual_entity = entity_type if isinstance(entity_type, str) and entity_type.strip() else None
    actual_user_id = user_id if isinstance(user_id, int) else None
    actual_skip = skip if isinstance(skip, int) else 0
    actual_limit = limit if isinstance(limit, int) else 50

    return AuditService.get_logs(
        db=db,
        action=actual_action,
        entity_type=actual_entity,
        user_id=actual_user_id,
        skip=actual_skip,
        limit=actual_limit,
    )
