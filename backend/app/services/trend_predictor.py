"""
Feature 3 — Violation Trend Prediction
Uses linear regression (scikit-learn) on historical daily counts to forecast next 7 days.
"""
import logging
from datetime import datetime, timedelta, date
from typing import Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import func

logger = logging.getLogger(__name__)

# Simple in-process cache: {timestamp: result}
_cache: dict = {}
_CACHE_TTL_SECONDS = 3600  # 1 hour

VIOLATION_TYPES = ["NO_HELMET", "SIGNAL_JUMP", "WRONG_WAY", "NO_SEATBELT", "SPEEDING", "OVERLOAD"]
MIN_DAYS_REQUIRED = 7


def _get_daily_counts(violation_type: str, db: Session) -> List[tuple]:
    """Returns list of (date, count) for the last 60 days for a given type."""
    from backend.app.models.violation import Violation

    cutoff = datetime.utcnow() - timedelta(days=60)
    rows = (
        db.query(
            func.date(Violation.timestamp).label("day"),
            func.count(Violation.id).label("cnt"),
        )
        .filter(Violation.type == violation_type, Violation.timestamp >= cutoff)
        .group_by(func.date(Violation.timestamp))
        .order_by(func.date(Violation.timestamp))
        .all()
    )
    return [(r.day, r.cnt) for r in rows]


def predict_violations(db: Session) -> Dict:
    """
    Returns forecast for next 7 days per violation type.
    Each entry: {date, predicted_count, lower, upper} or {"insufficient_data": True}
    Uses cache to avoid re-running regression on every request.
    """
    global _cache
    now = datetime.utcnow()

    # Check cache
    if _cache.get("ts") and (now - _cache["ts"]).total_seconds() < _CACHE_TTL_SECONDS:
        return _cache["data"]

    try:
        import numpy as np
        from sklearn.linear_model import LinearRegression
    except ImportError:
        logger.warning("scikit-learn/numpy not installed — trend prediction unavailable")
        return {}

    result = {}
    today = date.today()

    for vtype in VIOLATION_TYPES:
        rows = _get_daily_counts(vtype, db)

        if len(rows) < MIN_DAYS_REQUIRED:
            result[vtype] = {"insufficient_data": True, "days_available": len(rows)}
            continue

        # Build full date range (fill missing days with 0)
        date_map = {r[0]: r[1] for r in rows}
        start_date = min(date_map.keys())
        if isinstance(start_date, str):
            start_date = date.fromisoformat(start_date)

        all_dates = []
        d = start_date
        end_date = today
        while d <= end_date:
            all_dates.append(d)
            d += timedelta(days=1)

        X = np.array(range(len(all_dates))).reshape(-1, 1)
        y = np.array([date_map.get(str(d), date_map.get(d, 0)) for d in all_dates], dtype=float)

        model = LinearRegression()
        model.fit(X, y)

        residuals = y - model.predict(X)
        std_dev = float(np.std(residuals)) if len(residuals) > 1 else 1.0

        forecast = []
        base_idx = len(all_dates)
        for i in range(7):
            future_date = today + timedelta(days=i + 1)
            pred = float(model.predict([[base_idx + i]])[0])
            pred = max(0.0, round(pred, 1))
            lower = max(0.0, round(pred - std_dev, 1))
            upper = round(pred + std_dev, 1)
            forecast.append({
                "date": future_date.isoformat(),
                "predicted_count": pred,
                "lower": lower,
                "upper": upper,
            })

        result[vtype] = {
            "forecast": forecast,
            "days_of_data": len(all_dates),
            "insufficient_data": False,
        }

    _cache = {"ts": now, "data": result}
    return result
