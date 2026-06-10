import os
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import Optional
from datetime import datetime

from backend.app.db.session import get_db
from backend.app.models.violation import Violation
from backend.app.models.fine import Fine, FineConfig
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.api.dependencies import get_current_active_user, get_current_police_user
from backend.app.models.admin import User
from backend.app.schemas.base import PaginatedResponse
from pydantic import BaseModel
from sqlalchemy import func
from datetime import timedelta

router = APIRouter()


class ViolationResponse(BaseModel):
    id: int
    vehicle_type: Optional[str] = None
    video_id: Optional[int] = None
    timestamp: datetime
    type: str
    confidence_score: float
    screenshot_path: Optional[str] = None
    license_plate: Optional[str] = None
    owner_name: Optional[str] = None
    risk_score: Optional[float] = None
    risk_level: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None

    class Config:
        from_attributes = True


class ManualViolationCreate(BaseModel):
    license_plate: str
    vehicle_type: str
    type: str
    confidence_score: float = 1.0
    notes: Optional[str] = None


class ResolveViolationRequest(BaseModel):
    license_plate: str


def _enrich(violations: list, db: Session) -> list:
    """Attach owner_name and risk_score from VehicleRegistry to each violation dict."""
    if not violations:
        return violations
    plates = {v.license_plate.upper() for v in violations if v.license_plate}
    registry = {}
    if plates:
        rows = db.query(VehicleRegistry).filter(
            func.upper(VehicleRegistry.license_plate).in_(plates)
        ).all()
        registry = {r.license_plate.upper(): r for r in rows}

    from backend.app.services.risk_scorer import get_risk_level
    result = []
    for v in violations:
        d = ViolationResponse.model_validate(v).model_dump()
        if v.license_plate:
            reg = registry.get(v.license_plate.upper())
            if reg:
                d['owner_name'] = reg.owner_name
                d['risk_score'] = reg.risk_score or 0.0
                d['risk_level'] = get_risk_level(reg.risk_score or 0.0)
        result.append(d)
    return result


@router.get("/unresolved", response_model=list[ViolationResponse])
def get_unresolved_violations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    violations = (
        db.query(Violation)
        .filter(Violation.status == "unresolved")
        .order_by(desc(Violation.timestamp))
        .all()
    )
    return _enrich(violations, db)


@router.post("/manual", response_model=ViolationResponse)
def create_manual_violation(
    data: ManualViolationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    # VehicleRegistry lookup
    registry_entry = db.query(VehicleRegistry).filter(
        func.upper(VehicleRegistry.license_plate) == data.license_plate.upper()
    ).first()

    status = "resolved" if registry_entry else "unresolved"
    vehicle_type = registry_entry.vehicle_type if registry_entry else data.vehicle_type

    violation = Violation(
        vehicle_type=vehicle_type,
        video_id=None,
        type=data.type,
        confidence_score=data.confidence_score,
        license_plate=data.license_plate,
        status=status,
        notes=data.notes,
    )
    db.add(violation)
    db.commit()
    db.refresh(violation)

    # Create associated fine
    config = db.query(FineConfig).filter(FineConfig.violation_type == data.type).first()
    fine_amount = config.fine_amount if config else 500.0
    due_date = datetime.utcnow() + timedelta(days=30)
    fine = Fine(
        violation_id=violation.id,
        amount=fine_amount,
        due_date=due_date,
    )
    db.add(fine)
    db.commit()

    # Update risk score for this plate
    from backend.app.services.risk_scorer import update_risk_score
    update_risk_score(data.license_plate, db)

    return violation


@router.put("/{violation_id}/resolve", response_model=ViolationResponse)
def resolve_violation(
    violation_id: int,
    data: ResolveViolationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    violation = db.query(Violation).filter(Violation.id == violation_id).first()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation not found")

    registry_entry = db.query(VehicleRegistry).filter(
        func.upper(VehicleRegistry.license_plate) == data.license_plate.upper()
    ).first()

    violation.license_plate = data.license_plate
    violation.status = "resolved"
    if registry_entry:
        violation.vehicle_type = registry_entry.vehicle_type

    db.commit()
    db.refresh(violation)

    # Update risk score for this plate
    from backend.app.services.risk_scorer import update_risk_score
    update_risk_score(data.license_plate, db)

    return violation


@router.get("/", response_model=PaginatedResponse[ViolationResponse])
def get_violations(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    license_plate: Optional[str] = None,
    type: Optional[str] = None,
    vehicle_type: Optional[str] = None,
    status: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
):
    query = db.query(Violation)

    if current_user.role != "police":
        # Citizens see only violations matching their linked plate
        if not current_user.license_plate:
            return PaginatedResponse.create([], 0, page, page_size)
        query = query.filter(func.upper(Violation.license_plate) == current_user.license_plate.upper())

    # Apply filters
    if license_plate:
        query = query.filter(Violation.license_plate.ilike(f"%{license_plate}%"))
    if type:
        query = query.filter(Violation.type == type)
    if vehicle_type:
        query = query.filter(Violation.vehicle_type == vehicle_type)
    if status:
        query = query.filter(Violation.status == status)
    if date_from:
        query = query.filter(Violation.timestamp >= date_from)
    if date_to:
        query = query.filter(Violation.timestamp <= date_to)

    total = query.count()
    items = query.order_by(desc(Violation.timestamp)).offset((page - 1) * page_size).limit(page_size).all()

    return PaginatedResponse.create(_enrich(items, db), total, page, page_size)


class NLSearchRequest(BaseModel):
    query: str


@router.post("/search", response_model=dict)
def nl_search_violations(
    data: NLSearchRequest,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Feature 4 — Natural language search. Parses query via Claude then runs existing filters."""
    from backend.app.services.nl_search import parse_nl_query
    from fastapi import HTTPException

    try:
        filters = parse_nl_query(data.query)
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception:
        raise HTTPException(status_code=422, detail="Could not understand query — try being more specific.")

    query = db.query(Violation)

    if filters.get("plate"):
        query = query.filter(Violation.license_plate.ilike(f"%{filters['plate']}%"))
    if filters.get("violation_type"):
        query = query.filter(Violation.type == filters["violation_type"])
    if filters.get("vehicle_type"):
        query = query.filter(Violation.vehicle_type == filters["vehicle_type"])
    if filters.get("status"):
        query = query.filter(Violation.status == filters["status"])
    if filters.get("from_date"):
        query = query.filter(Violation.timestamp >= filters["from_date"])
    if filters.get("to_date"):
        query = query.filter(Violation.timestamp <= filters["to_date"])

    total = query.count()
    items = query.order_by(desc(Violation.timestamp)).offset((page - 1) * page_size).limit(page_size).all()

    return {
        "items": _enrich(items, db),
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
        "parsed_filters": filters,
    }
