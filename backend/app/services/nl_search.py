"""
Feature 4 — Natural Language Violation/Fine Search
Calls Anthropic Claude to convert plain-English queries into structured filter JSON.
"""
import os
import json
import logging
import httpx
from datetime import date

logger = logging.getLogger(__name__)

ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages"
MODEL = "claude-sonnet-4-5"

SYSTEM_PROMPT = """You are a filter parser for a traffic violation management system.
Convert the user's query into a JSON filter object.
Respond ONLY with valid JSON. No preamble, no markdown, no explanation.

Available filter keys:
- plate (string, partial match on license plate)
- violation_type (one of: NO_HELMET, SIGNAL_JUMP, WRONG_WAY, NO_SEATBELT, SPEEDING, OVERLOAD)
- vehicle_type (one of: Car, Bike, Truck, Bus)
- status (one of: resolved, unresolved)
- from_date (ISO date string YYYY-MM-DD)
- to_date (ISO date string YYYY-MM-DD)
- min_amount (number, rupees)
- max_amount (number, rupees)

Only include keys that are clearly mentioned. Omit the rest.
If nothing matches, return {}.
Today's date: {today}"""


def parse_nl_query(query_text: str) -> dict:
    """
    Parse a natural language query into a filter dict.
    Returns {} if nothing understood.
    Raises ValueError if API key not configured.
    """
    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    if not api_key or api_key == "your-anthropic-api-key-here":
        raise ValueError("ANTHROPIC_API_KEY not configured")

    today = date.today().isoformat()
    system = SYSTEM_PROMPT.replace("{today}", today)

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
                "max_tokens": 300,
                "system": system,
                "messages": [{"role": "user", "content": query_text}],
            },
            timeout=15.0,
        )
        response.raise_for_status()
        content = response.json()["content"][0]["text"].strip()

        # Strip markdown code fences if present
        if content.startswith("```"):
            content = content.split("```")[1]
            if content.startswith("json"):
                content = content[4:]
            content = content.strip()

        filters = json.loads(content)
        if not isinstance(filters, dict):
            return {}
        return filters
    except json.JSONDecodeError:
        logger.warning(f"NL search: Claude returned non-JSON for query: {query_text!r}")
        return {}
    except Exception as e:
        logger.warning(f"NL search API call failed: {e}")
        raise
