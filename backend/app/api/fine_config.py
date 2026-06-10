from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from backend.app.db.session import get_db
from backend.app.models.fine import FineConfig
from backend.app.api.dependencies import get_current_police_user
from backend.app.models.admin import User

router = APIRouter()


class FineConfigResponse(BaseModel):
    id: int
    violation_type: str
    fine_amount: float

    class Config:
        from_attributes = True


class FineConfigUpdate(BaseModel):
    fine_amount: float


@router.get("/", response_model=list[FineConfigResponse])
def get_fine_configs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    return db.query(FineConfig).all()


@router.put("/{violation_type}", response_model=FineConfigResponse)
def update_fine_config(
    violation_type: str,
    data: FineConfigUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    if data.fine_amount <= 0:
        raise HTTPException(status_code=422, detail="Fine amount must be a positive number")

    config = db.query(FineConfig).filter(FineConfig.violation_type == violation_type).first()
    if not config:
        raise HTTPException(status_code=404, detail=f"No FineConfig found for type: {violation_type}")

    config.fine_amount = data.fine_amount
    db.commit()
    db.refresh(config)
    return config
