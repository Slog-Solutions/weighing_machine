"""
Role-Based Access Control (RBAC) Permissions
Defines user roles and permission verification dependencies.
"""
from enum import Enum
from typing import List
from fastapi import HTTPException, status


class UserRole(str, Enum):
    ADMINISTRATOR = "ADMINISTRATOR"
    INVENTORY_MANAGER = "INVENTORY_MANAGER"
    OPERATOR = "OPERATOR"


class RoleChecker:
    """
    FastAPI dependency to verify that the authenticated user possesses one of the allowed roles.
    """

    def __init__(self, allowed_roles: List[UserRole]):
        self.allowed_roles = allowed_roles

    def __call__(self, user: "User") -> "User":
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Inactive user account"
            )

        if user.role not in [r.value for r in self.allowed_roles]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Operation not permitted for role: {user.role}"
            )
        return user


# Common role requirement dependencies
require_admin = RoleChecker([UserRole.ADMINISTRATOR])
require_manager_or_admin = RoleChecker([UserRole.ADMINISTRATOR, UserRole.INVENTORY_MANAGER])
require_any_authenticated = RoleChecker([UserRole.ADMINISTRATOR, UserRole.INVENTORY_MANAGER, UserRole.OPERATOR])
