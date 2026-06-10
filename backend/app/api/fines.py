import uuid
import io
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.db.session import get_db
from backend.app.models.fine import Fine, FineConfig
from backend.app.api.dependencies import get_current_active_user, get_current_police_user
from backend.app.models.admin import User
from backend.app.models.violation import Violation
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.schemas.base import PaginatedResponse
from pydantic import BaseModel, validator
from sqlalchemy import func

router = APIRouter()


class FineResponse(BaseModel):
    id: int
    violation_id: int
    amount: float
    payment_status: str
    receipt_number: Optional[str] = None
    due_date: Optional[datetime] = None
    dispute_status: Optional[str] = None
    dispute_reason: Optional[str] = None
    ai_recommendation: Optional[str] = None
    ai_reasoning: Optional[str] = None
    license_plate: Optional[str] = None
    owner_name: Optional[str] = None

    @validator("payment_status", always=True, pre=False)
    def compute_overdue(cls, v, values):
        due_date = values.get("due_date")
        if v == "unpaid" and due_date is not None and due_date < datetime.utcnow():
            return "overdue"
        return v

    class Config:
        from_attributes = True


class AssignFineRequest(BaseModel):
    license_plate: str


class DisputeRequest(BaseModel):
    dispute_reason: Optional[str] = None


def _check_fine_ownership(fine: Fine, current_user: User, db: Session):
    """Verify citizen owns this fine via license plate."""
    if current_user.role == "police":
        return
    violation = db.query(Violation).filter(Violation.id == fine.violation_id).first()
    if not violation or violation.license_plate != current_user.license_plate:
        raise HTTPException(status_code=403, detail="Not authorized to access this fine")


def _enrich_fines(fines: list, db: Session) -> list:
    """Attach license_plate and owner_name to each fine from its linked violation + VehicleRegistry."""
    if not fines:
        return []
    violation_ids = [f.violation_id for f in fines]
    violations = {v.id: v for v in db.query(Violation).filter(Violation.id.in_(violation_ids)).all()}

    plates = {v.license_plate.upper() for v in violations.values() if v.license_plate}
    registry = {}
    if plates:
        rows = db.query(VehicleRegistry).filter(
            func.upper(VehicleRegistry.license_plate).in_(plates)
        ).all()
        registry = {r.license_plate.upper(): r.owner_name for r in rows}

    result = []
    for f in fines:
        d = FineResponse.model_validate(f).model_dump()
        viol = violations.get(f.violation_id)
        if viol and viol.license_plate:
            d['license_plate'] = viol.license_plate
            d['owner_name'] = registry.get(viol.license_plate.upper())
        # Carry AI fields from model
        d['ai_recommendation'] = f.ai_recommendation
        d['ai_reasoning'] = f.ai_reasoning
        result.append(d)
    return result


@router.get("/", response_model=PaginatedResponse[FineResponse])
def get_fines(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    payment_status: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
):
    query = db.query(Fine)
    needs_violation_join = False

    if current_user.role != "police":
        if not current_user.license_plate:
            return PaginatedResponse.create([], 0, page, page_size)
        query = query.join(Violation, Fine.violation_id == Violation.id).filter(
            func.upper(Violation.license_plate) == current_user.license_plate.upper()
        )
        needs_violation_join = True

    if date_from or date_to:
        if not needs_violation_join:
            query = query.join(Violation, Fine.violation_id == Violation.id)
            needs_violation_join = True
        if date_from:
            query = query.filter(Violation.timestamp >= date_from)
        if date_to:
            query = query.filter(Violation.timestamp <= date_to)

    if payment_status:
        query = query.filter(Fine.payment_status == payment_status)

    total = query.count()
    items = query.order_by(desc(Fine.id)).offset((page - 1) * page_size).limit(page_size).all()

    return PaginatedResponse.create(_enrich_fines(items, db), total, page, page_size)


@router.put("/{fine_id}/assign", response_model=FineResponse)
def assign_fine(
    fine_id: int,
    data: AssignFineRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Assign or reassign a fine to a license plate (and look up owner from VehicleRegistry)."""
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")

    violation = db.query(Violation).filter(Violation.id == fine.violation_id).first()
    if not violation:
        raise HTTPException(status_code=404, detail="Linked violation not found")

    plate = data.license_plate.strip().upper()
    registry_entry = db.query(VehicleRegistry).filter(
        func.upper(VehicleRegistry.license_plate) == plate
    ).first()

    violation.license_plate = plate
    violation.status = "resolved" if registry_entry else "unresolved"
    if registry_entry:
        violation.vehicle_type = registry_entry.vehicle_type

    db.commit()
    db.refresh(fine)
    return _enrich_fines([fine], db)[0]


@router.put("/{fine_id}/pay", response_model=FineResponse)
def pay_fine(
    fine_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
):
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")

    _check_fine_ownership(fine, current_user, db)

    if fine.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Fine is already paid")

    fine.payment_status = "paid"
    fine.receipt_number = f"RCPT-{str(uuid.uuid4())[:8].upper()}"
    db.commit()
    db.refresh(fine)
    return fine


@router.post("/{fine_id}/dispute")
def submit_dispute(
    fine_id: int,
    data: DisputeRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
):
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")

    _check_fine_ownership(fine, current_user, db)

    if fine.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Cannot dispute a paid fine")
    if fine.dispute_status == "pending":
        raise HTTPException(status_code=409, detail="A dispute is already pending for this fine")

    fine.dispute_status = "pending"
    fine.dispute_reason = data.dispute_reason
    db.commit()
    db.refresh(fine)

    # Trigger AI analysis in background
    from backend.app.services.dispute_ai import analyze_dispute_and_save
    from backend.app.db.session import SessionLocal

    def _run_ai(fid: int):
        _db = SessionLocal()
        try:
            analyze_dispute_and_save(fid, _db)
        finally:
            _db.close()

    background_tasks.add_task(_run_ai, fine_id)

    return {"message": "Dispute submitted successfully"}


@router.put("/{fine_id}/dispute/accept")
def accept_dispute(
    fine_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")

    fine.dispute_status = "accepted"
    fine.payment_status = "waived"
    db.commit()
    db.refresh(fine)
    return {"message": "Dispute accepted, fine waived"}


@router.put("/{fine_id}/dispute/reject")
def reject_dispute(
    fine_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")

    fine.dispute_status = "rejected"
    db.commit()
    db.refresh(fine)
    return {"message": "Dispute rejected"}


@router.get("/{fine_id}/receipt")
def download_receipt(
    fine_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
):
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")

    if fine.payment_status != "paid":
        raise HTTPException(status_code=400, detail="Receipt is only available for paid fines")

    # Check ownership for citizens
    if current_user.role != "police":
        violation = db.query(Violation).filter(Violation.id == fine.violation_id).first()
        if not violation or violation.license_plate != current_user.license_plate:
            raise HTTPException(status_code=403, detail="Not authorized to access this receipt")

    violation = db.query(Violation).filter(Violation.id == fine.violation_id).first()

    # Generate PDF using reportlab
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import inch

        buffer = io.BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=A4)
        styles = getSampleStyleSheet()
        story = []

        title_style = ParagraphStyle('Title', parent=styles['Heading1'], fontSize=20, spaceAfter=20)
        story.append(Paragraph("Traffic Fine Receipt", title_style))
        story.append(Spacer(1, 0.2 * inch))

        reference = f"REF-{fine.receipt_number or uuid.uuid4().hex[:8].upper()}"
        data = [
            ["Receipt Number", fine.receipt_number or "N/A"],
            ["Reference", reference],
            ["Fine Amount", f"Rs. {fine.amount:.2f}"],
            ["Violation Type", violation.type if violation else "N/A"],
            ["License Plate", violation.license_plate if violation and violation.license_plate else "N/A"],
            ["Payment Date", datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")],
            ["Status", "PAID"],
        ]

        table = Table(data, colWidths=[2.5 * inch, 3.5 * inch])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (0, -1), colors.lightgrey),
            ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
            ('FONTSIZE', (0, 0), (-1, -1), 11),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('PADDING', (0, 0), (-1, -1), 8),
        ]))
        story.append(table)
        story.append(Spacer(1, 0.5 * inch))
        story.append(Paragraph("This is an official receipt for your traffic fine payment.", styles['Normal']))

        doc.build(story)
        buffer.seek(0)

        return StreamingResponse(
            buffer,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=receipt_{fine_id}.pdf"}
        )
    except ImportError:
        raise HTTPException(status_code=500, detail="PDF generation library not available")


class NLFineSearchRequest(BaseModel):
    query: str


@router.post("/search", response_model=dict)
def nl_search_fines(
    data: NLFineSearchRequest,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    """Feature 4 — Natural language fine search."""
    from backend.app.services.nl_search import parse_nl_query

    try:
        filters = parse_nl_query(data.query)
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception:
        raise HTTPException(status_code=422, detail="Could not understand query — try being more specific.")

    query = db.query(Fine).join(Violation, Fine.violation_id == Violation.id)

    if filters.get("plate"):
        query = query.filter(Violation.license_plate.ilike(f"%{filters['plate']}%"))
    if filters.get("violation_type"):
        query = query.filter(Violation.type == filters["violation_type"])
    if filters.get("vehicle_type"):
        query = query.filter(Violation.vehicle_type == filters["vehicle_type"])
    if filters.get("from_date"):
        query = query.filter(Violation.timestamp >= filters["from_date"])
    if filters.get("to_date"):
        query = query.filter(Violation.timestamp <= filters["to_date"])
    if filters.get("min_amount"):
        query = query.filter(Fine.amount >= float(filters["min_amount"]))
    if filters.get("max_amount"):
        query = query.filter(Fine.amount <= float(filters["max_amount"]))

    total = query.count()
    items = query.order_by(desc(Fine.id)).offset((page - 1) * page_size).limit(page_size).all()

    return {
        "items": _enrich_fines(items, db),
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
        "parsed_filters": filters,
    }
