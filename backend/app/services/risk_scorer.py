"""
Feature 1 — Repeat Offender Risk Scoring
Computes a 0–100 risk score for a license plate based on violation history.
"""
import logging
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import func

logger = logging.getLogger(__name__)

# Severity weights per violation type
SEVERITY_WEIGHTS = {
    "SIGNAL_JUMP": 1.0,
    "WRONG_WAY": 1.0,
    "OVERLOAD": 0.9,
    "SPEEDING": 0.8,
    "NO_HELMET": 0.7,
    "NO_SEATBELT": 0.4,
}
DEFAULT_WEIGHT = 0.5

# Score thresholds
RISK_LEVELS = [
    (76, "critical"),
    (51, "high"),
    (26, "medium"),
    (0,  "low"),
]


def get_risk_level(score: float) -> str:
    for threshold, label in RISK_LEVELS:
        if score >= threshold:
            return label
    return "low"


def compute_risk_score(plate: str, db: Session) -> float:
    """
    Compute risk score for a plate. Returns 0.0–100.0.
    Formula: sum of weighted violations, recency-adjusted, frequency-multiplied, clamped to 100.
    """
    from backend.app.models.violation import Violation

    if not plate:
        return 0.0

    violations = db.query(Violation).filter(
        func.upper(Violation.license_plate) == plate.upper()
    ).all()

    if not violations:
        return 0.0

    now = datetime.utcnow()
    cutoff_half = now - timedelta(days=180)  # 6 months

    weighted_sum = 0.0
    for v in violations:
        weight = SEVERITY_WEIGHTS.get(v.type, DEFAULT_WEIGHT)
        ts = v.timestamp
        # Make timezone-naive for comparison
        if ts and hasattr(ts, 'tzinfo') and ts.tzinfo is not None:
            ts = ts.replace(tzinfo=None)
        if ts and ts < cutoff_half:
            weight *= 0.5  # older violations count half
        weighted_sum += weight

    # Frequency multiplier: more violations = higher multiplier
    count = len(violations)
    frequency_multiplier = 1.0 + (count - 1) * 0.15  # each extra violation adds 15%

    raw_score = weighted_sum * frequency_multiplier * 10
    return min(round(raw_score, 1), 100.0)


def update_risk_score(plate: str, db: Session) -> None:
    """Recompute and persist risk_score to VehicleRegistry for the given plate."""
    from backend.app.models.vehicle_registry import VehicleRegistry

    if not plate:
        return
    try:
        score = compute_risk_score(plate, db)
        entry = db.query(VehicleRegistry).filter(
            func.upper(VehicleRegistry.license_plate) == plate.upper()
        ).first()
        if entry:
            entry.risk_score = score
            db.commit()
    except Exception as e:
        logger.warning(f"Failed to update risk score for {plate}: {e}")
