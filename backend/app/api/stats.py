from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from typing import Optional
from datetime import datetime

from backend.app.db.session import get_db
from backend.app.models.violation import Violation
from backend.app.models.fine import Fine
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.api.dependencies import get_current_police_user
from backend.app.models.admin import User

router = APIRouter()


@router.get("/")
def get_stats(
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    v_query = db.query(Violation)
    f_query = db.query(Fine)

    if date_from:
        v_query = v_query.filter(Violation.timestamp >= date_from)
        f_query = f_query.join(Violation, Fine.violation_id == Violation.id).filter(
            Violation.timestamp >= date_from
        )
    if date_to:
        v_query = v_query.filter(Violation.timestamp <= date_to)
        if not date_from:
            f_query = f_query.join(Violation, Fine.violation_id == Violation.id)
        f_query = f_query.filter(Violation.timestamp <= date_to)

    total_violations = v_query.count()

    # Fines aggregations
    fines_base = db.query(Fine)
    if date_from or date_to:
        fines_base = fines_base.join(Violation, Fine.violation_id == Violation.id)
        if date_from:
            fines_base = fines_base.filter(Violation.timestamp >= date_from)
        if date_to:
            fines_base = fines_base.filter(Violation.timestamp <= date_to)

    total_fines = fines_base.count()
    total_collected = fines_base.filter(Fine.payment_status == "paid").with_entities(
        func.coalesce(func.sum(Fine.amount), 0.0)
    ).scalar()

    # Violations by type
    type_query = db.query(Violation.type, func.count(Violation.id).label("count"))
    if date_from:
        type_query = type_query.filter(Violation.timestamp >= date_from)
    if date_to:
        type_query = type_query.filter(Violation.timestamp <= date_to)
    violations_by_type = [
        {"type": row.type, "count": row.count}
        for row in type_query.group_by(Violation.type).all()
    ]

    # Violations by vehicle type
    vehicle_query = db.query(Violation.vehicle_type, func.count(Violation.id).label("count"))
    if date_from:
        vehicle_query = vehicle_query.filter(Violation.timestamp >= date_from)
    if date_to:
        vehicle_query = vehicle_query.filter(Violation.timestamp <= date_to)
    violations_by_vehicle = [
        {"vehicle_type": row.vehicle_type, "count": row.count}
        for row in vehicle_query.group_by(Violation.vehicle_type).all()
    ]

    # Fines by status
    status_query = db.query(Fine.payment_status, func.count(Fine.id).label("count"))
    if date_from or date_to:
        status_query = status_query.join(Violation, Fine.violation_id == Violation.id)
        if date_from:
            status_query = status_query.filter(Violation.timestamp >= date_from)
        if date_to:
            status_query = status_query.filter(Violation.timestamp <= date_to)
    fines_by_status = [
        {"status": row.payment_status, "count": row.count}
        for row in status_query.group_by(Fine.payment_status).all()
    ]

    return {
        "total_violations": total_violations,
        "total_fines": total_fines,
        "total_collected": float(total_collected),
        "violations_by_type": violations_by_type,
        "violations_by_vehicle": violations_by_vehicle,
        "fines_by_status": fines_by_status,
    }


@router.get("/risk-leaderboard")
def get_risk_leaderboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Feature 1 — Top 10 plates by risk score with violation breakdown."""
    from backend.app.services.risk_scorer import get_risk_level

    top = (
        db.query(VehicleRegistry)
        .filter(VehicleRegistry.risk_score > 0)
        .order_by(desc(VehicleRegistry.risk_score))
        .limit(10)
        .all()
    )

    result = []
    for entry in top:
        count = db.query(Violation).filter(
            func.upper(Violation.license_plate) == entry.license_plate.upper()
        ).count()
        # Breakdown by type
        breakdown = db.query(
            Violation.type, func.count(Violation.id).label("cnt")
        ).filter(
            func.upper(Violation.license_plate) == entry.license_plate.upper()
        ).group_by(Violation.type).all()

        result.append({
            "license_plate": entry.license_plate,
            "owner_name": entry.owner_name,
            "vehicle_type": entry.vehicle_type,
            "risk_score": entry.risk_score or 0.0,
            "risk_level": get_risk_level(entry.risk_score or 0.0),
            "total_violations": count,
            "breakdown": [{"type": r.type, "count": r.cnt} for r in breakdown],
        })

    return result


@router.get("/predictions")
def get_predictions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Feature 3 — 7-day violation count forecast per type."""
    from backend.app.services.trend_predictor import predict_violations
    return predict_violations(db)


@router.get("/anomalies")
def get_anomalies(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Feature 5 — Z-score anomaly detection on today's violation counts."""
    from backend.app.services.anomaly_detector import detect_anomalies
    return detect_anomalies(db)
