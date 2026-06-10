from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional
from pydantic import BaseModel

from backend.app.db.session import get_db
from backend.app.models.admin import User
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.api.dependencies import get_current_police_user

router = APIRouter()


class UserAdminResponse(BaseModel):
    id: int
    name: str
    email: str
    role: str
    vehicle_type: Optional[str] = None
    license_plate: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True


class RegistryUserOption(BaseModel):
    """Unified option for the resolve dropdown — covers both registered users and registry-only entries."""
    id: Optional[int] = None          # User.id if registered, None if registry-only
    name: str
    license_plate: str
    vehicle_type: Optional[str] = None
    source: str                        # "user" | "registry"


@router.get("/users", response_model=list[UserAdminResponse])
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    return db.query(User).all()


@router.get("/citizens", response_model=list[UserAdminResponse])
def list_citizens(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Returns only citizen accounts that have a linked license plate."""
    return db.query(User).filter(
        User.role == "citizen",
        User.license_plate.isnot(None),
        User.license_plate != ""
    ).all()


@router.get("/resolve-options", response_model=list[RegistryUserOption])
def get_resolve_options(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """
    Returns a merged list of registered citizens + VehicleRegistry entries
    for use in the violation resolve dropdown.
    Registered citizens take priority; registry-only entries fill the rest.
    """
    # Registered citizens with a plate
    citizens = db.query(User).filter(
        User.role == "citizen",
        User.license_plate.isnot(None),
        User.license_plate != ""
    ).all()

    citizen_plates = {u.license_plate.upper() for u in citizens}

    options = [
        RegistryUserOption(
            id=u.id,
            name=u.name,
            license_plate=u.license_plate,
            vehicle_type=u.vehicle_type,
            source="user"
        )
        for u in citizens
    ]

    # VehicleRegistry entries not already covered by a citizen account
    registry_entries = db.query(VehicleRegistry).all()
    for entry in registry_entries:
        if entry.license_plate.upper() not in citizen_plates:
            options.append(RegistryUserOption(
                id=None,
                name=entry.owner_name,
                license_plate=entry.license_plate,
                vehicle_type=entry.vehicle_type,
                source="registry"
            ))

    return options


@router.put("/users/{user_id}/deactivate")
def deactivate_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.is_active = False
    db.commit()
    return {"message": f"User {user.email} has been deactivated"}
