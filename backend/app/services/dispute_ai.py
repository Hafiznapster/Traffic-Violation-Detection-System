"""
Feature 2 — AI-Powered Dispute Resolution Assistant
Calls Anthropic Claude to analyze a dispute and return a recommendation.
"""
import os
import json
import logging
import httpx
from sqlalchemy.orm import Session
from sqlalchemy import func

logger = logging.getLogger(__name__)

ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages"
MODEL = "claude-sonnet-4-5"


def _get_api_key() -> str:
    key = os.getenv("ANTHROPIC_API_KEY", "")
    return key


def analyze_dispute(fine_id: int, db: Session) -> dict:
    """
    Fetch fine + violation + citizen history, call Claude, return
    {"recommendation": "accept|reject|review", "reasoning": "..."}
    Returns None if API key not set or call fails.
    """
    from backend.app.models.fine import Fine
    from backend.app.models.violation import Violation

    api_key = _get_api_key()
    if not api_key or api_key == "your-anthropic-api-key-here":
        logger.warning("ANTHROPIC_API_KEY not set — skipping AI dispute analysis")
        return None

    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        return None

    violation = db.query(Violation).filter(Violation.id == fine.violation_id).first()
    if not violation:
        return None

    # Count prior violations for this plate
    prior_count = 0
    if violation.license_plate:
        prior_count = db.query(Violation).filter(
            func.upper(Violation.license_plate) == violation.license_plate.upper(),
            Violation.id != violation.id
        ).count()

    is_first = prior_count == 0
    dispute_reason = fine.dispute_reason or "(no reason provided)"
    violation_type = violation.type or "UNKNOWN"
    amount = fine.amount or 0

    prompt = f"""Analyze this traffic fine dispute.
Violation type: {violation_type}
Fine amount: Rs. {amount}
Citizen's dispute reason: "{dispute_reason}"
Citizen's prior violation count: {prior_count}
First-time offender: {is_first}

Recommend accept, reject, or review."""

    try:
        response = httpx.post(
            ANTHROPIC_API_URL,
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": MODEL,
                "max_tokens": 200,
                "system": (
                    "You are a traffic violation dispute analyzer. "
                    "Respond ONLY with valid JSON. No preamble, no markdown. "
                    'Format: {"recommendation": "accept|reject|review", "reasoning": "one sentence"}'
                ),
                "messages": [{"role": "user", "content": prompt}],
            },
            timeout=15.0,
        )
        response.raise_for_status()
        content = response.json()["content"][0]["text"].strip()
        result = json.loads(content)
        rec = result.get("recommendation", "review").lower()
        if rec not in ("accept", "reject", "review"):
            rec = "review"
        return {"recommendation": rec, "reasoning": result.get("reasoning", "")}
    except Exception as e:
        logger.warning(f"Dispute AI call failed for fine {fine_id}: {e}")
        return None


def analyze_dispute_and_save(fine_id: int, db: Session) -> None:
    """Background-safe wrapper: analyze and persist result to DB."""
    from backend.app.models.fine import Fine
    result = analyze_dispute(fine_id, db)
    if result:
        fine = db.query(Fine).filter(Fine.id == fine_id).first()
        if fine:
            fine.ai_recommendation = result["recommendation"]
            fine.ai_reasoning = result["reasoning"]
            db.commit()
