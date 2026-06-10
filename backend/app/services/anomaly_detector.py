"""
Feature 5 — Anomaly Detection on Violation Patterns
Uses Z-score on 30-day rolling history to flag unusual spikes.
"""
import logging
from datetime import datetime, timedelta, date
from typing import List, Dict
from sqlalchemy.orm import Session
from sqlalchemy import func

logger = logging.getLogger(__name__)

VIOLATION_TYPES = ["NO_HELMET", "SIGNAL_JUMP", "WRONG_WAY", "NO_SEATBELT", "SPEEDING", "OVERLOAD"]
MIN_DAYS_REQUIRED = 7
Z_WARNING = 2.0
Z_CRITICAL = 3.0


def detect_anomalies(db: Session) -> List[Dict]:
    """
    For each violation type, compute Z-score of today's count vs 30-day history.
    Returns list of anomaly dicts for types with Z-score > Z_WARNING.
    """
    try:
        import numpy as np
    except ImportError:
        logger.warning("numpy not installed — anomaly detection unavailable")
        return []

    from backend.app.models.violation import Violation

    today = date.today()
    cutoff = datetime.utcnow() - timedelta(days=31)

    anomalies = []

    for vtype in VIOLATION_TYPES:
        rows = (
            db.query(
                func.date(Violation.timestamp).label("day"),
                func.count(Violation.id).label("cnt"),
            )
            .filter(Violation.type == vtype, Violation.timestamp >= cutoff)
            .group_by(func.date(Violation.timestamp))
            .order_by(func.date(Violation.timestamp))
            .all()
        )

        if len(rows) < MIN_DAYS_REQUIRED:
            continue

        date_map = {}
        for r in rows:
            d = r.day
            if isinstance(d, str):
                d = date.fromisoformat(d)
            date_map[d] = r.cnt

        today_count = date_map.get(today, 0)

        # Historical counts (exclude today)
        historical = [v for k, v in date_map.items() if k != today]
        if len(historical) < MIN_DAYS_REQUIRED:
            continue

        arr = np.array(historical, dtype=float)
        mean = float(np.mean(arr))
        std = float(np.std(arr))

        if std < 0.01:
            continue  # no variance, skip

        z_score = (today_count - mean) / std

        if z_score >= Z_WARNING:
            severity = "critical" if z_score >= Z_CRITICAL else "warning"
            pct_change = ((today_count - mean) / mean * 100) if mean > 0 else 0
            anomalies.append({
                "type": vtype,
                "today_count": today_count,
                "baseline_mean": round(mean, 1),
                "z_score": round(z_score, 2),
                "percent_change": round(pct_change, 0),
                "severity": severity,
            })

    # Sort by z_score descending
    anomalies.sort(key=lambda x: x["z_score"], reverse=True)
    return anomalies
