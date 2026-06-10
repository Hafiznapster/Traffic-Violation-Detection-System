# AI Features Implementation Plan
### Intelligent Traffic Violation Detection System

---

## Overview

| | |
|---|---|
| **Total features** | 5 AI-powered additions |
| **Estimated time** | ~8 days |
| **New dependencies** | `httpx`, `scikit-learn`, `numpy` |
| **API required** | Anthropic API (`ANTHROPIC_API_KEY`) |

---

## Timeline

| Day 1–2 | Day 3–4 | Day 5–6 | Day 7–8 |
|---|---|---|---|
| Risk Scoring + Dispute AI | Trend Prediction | NL Search | Anomaly Detection |

---

## Setup (Do This First)

1. Add to `requirements.txt`:
   ```
   httpx>=0.25.0
   scikit-learn>=1.3.0
   numpy>=1.24.0
   ```

2. Add to `.env` and `.env.example`:
   ```
   ANTHROPIC_API_KEY=your-key-here
   ```

3. Seed at least 7–10 days of historical violations in the DB so prediction and anomaly features have enough data for the demo.

---

## Feature 1 — Repeat Offender Risk Scoring

**What it does:** Each vehicle plate gets a computed risk score (0–100) based on violation count, severity weights, recency, and frequency. Color-coded badge appears in the violations table. High-risk plates are auto-flagged.

**Estimated time:** ~1 day  
**New dependencies:** None (uses existing SQLAlchemy + numpy)

### Backend

| Step | What to do | File |
|---|---|---|
| 1 | Add `risk_score` (Float) column to `VehicleRegistry` model. Create Alembic migration. | `models/vehicle_registry.py`, `alembic/versions/` |
| 2 | Create `compute_risk_score(plate)` function. Query all violations for the plate. Apply weighted formula: each violation type has a severity weight (e.g. SIGNAL_JUMP=1.0, NO_HELMET=0.7, NO_SEATBELT=0.4). Violations older than 6 months count at half weight. Multiply by frequency factor. Clamp result to 0–100. | `services/risk_scorer.py` *(new)* |
| 3 | Call `compute_risk_score()` whenever a new violation is saved for a plate. Store result back to `VehicleRegistry.risk_score`. | `api/processing.py`, `api/violations.py` |
| 4 | Add `risk=high/medium/low` filter param to `GET /violations`. Add `risk_score` field to violation response schema. | `api/violations.py`, `schemas/base.py` |
| 5 | Add `GET /stats/risk-leaderboard` endpoint returning top 10 plates by risk score with violation count breakdown. | `api/stats.py` |

### Frontend

| Step | What to do | File |
|---|---|---|
| 1 | Create `RiskBadge` component — colored pill (green / amber / red / critical) based on score range (0–25 / 26–50 / 51–75 / 76–100). Used inline in violations table Owner column. | `components/RiskBadge.jsx` *(new)* |
| 2 | Add "Risk Level" filter dropdown to violations page filter bar (All / Low / Medium / High / Critical). | `pages/Violations.jsx` |
| 3 | Add "Risk Leaderboard" card to Stats page — table of top 10 plates with a mini bar chart using Recharts. Clicking a plate navigates to filtered violations. | `pages/Stats.jsx` |

---

## Feature 2 — AI-Powered Dispute Resolution Assistant

**What it does:** When a citizen submits a dispute, the Anthropic API analyzes the dispute reason, violation type, citizen's full violation history, and first-offender status. Returns a structured recommendation (Accept / Reject / Review) with a one-sentence reasoning. Police see this inline on the fines page.

**Estimated time:** ~1 day  
**New dependencies:** `httpx`, Anthropic API key

### Backend

| Step | What to do | File |
|---|---|---|
| 1 | Add `ai_recommendation` (String: "accept"/"reject"/"review") and `ai_reasoning` (String) columns to `Fine` model. Create migration. | `models/fine.py`, `alembic/versions/` |
| 2 | Create `analyze_dispute(fine_id)` function. Fetch fine + violation + citizen history. Build a structured prompt. Call Anthropic API (`claude-sonnet-4-20250514`). Parse JSON response for recommendation + reasoning. | `services/dispute_ai.py` *(new)* |
| 3 | In `POST /fines/{id}/dispute`, after saving the dispute reason, call `analyze_dispute(fine_id)` as a FastAPI `BackgroundTask`. Store the result to DB when done. | `api/fines.py` |
| 4 | Add `ai_recommendation` and `ai_reasoning` to the fine response schema. | `schemas/base.py` |

### Frontend

| Step | What to do | File |
|---|---|---|
| 1 | On the police fines table, for rows with `dispute_status = "pending"`, show an "AI verdict" section below the dispute reason — colored badge (green=accept, red=reject, amber=review) + reasoning text in italics. | `pages/Fines.jsx` |
| 2 | Add a tooltip on the AI badge listing what factors were considered (first-time offender, violation severity, reason quality). | `pages/Fines.jsx` |

### Prompt structure (for `dispute_ai.py`)

```
System: You are a traffic violation dispute analyzer. Respond ONLY with valid JSON.
        No preamble, no markdown. Format: {"recommendation": "accept|reject|review", "reasoning": "one sentence"}

User: Analyze this dispute.
      Violation type: {violation_type}
      Fine amount: Rs. {amount}
      Citizen's dispute reason: "{dispute_reason}"
      Citizen's prior violation count: {prior_count}
      First-time offender: {is_first}
      
      Recommend accept, reject, or review.
```

---

## Feature 3 — Violation Trend Prediction

**What it does:** Uses historical daily violation counts to forecast the next 7 days per violation type using linear regression. Displayed as a forecast line chart on the Stats page with confidence bands.

**Estimated time:** ~2 days  
**New dependencies:** `scikit-learn`, `numpy`

### Backend

| Step | What to do | File |
|---|---|---|
| 1 | Add `scikit-learn` and `numpy` to `requirements.txt`. No DB schema changes needed. | `requirements.txt` |
| 2 | Create `predict_violations()` function. Query violations grouped by date and type. For each type with 7+ days of data, fit `LinearRegression` on day-index → count. Predict next 7 days. Compute simple confidence bounds (±1 std dev). Return `{violation_type: [{date, predicted_count, lower, upper}]}`. | `services/trend_predictor.py` *(new)* |
| 3 | Add `GET /stats/predictions` endpoint. Calls trend predictor and returns forecast JSON. Cache result for 1 hour using a simple `dict + timestamp` to avoid re-running regression on every request. | `api/stats.py` |
| 4 | Handle cold-start: if a violation type has fewer than 7 days of data, return `{"insufficient_data": true}` for that type instead of crashing. | `services/trend_predictor.py` |

### Frontend

| Step | What to do | File |
|---|---|---|
| 1 | Add "Predicted — next 7 days" section to Stats page. Fetch from `/stats/predictions`. Render as Recharts `ComposedChart` with `Line` for predicted counts and `Area` for confidence bands per violation type. | `pages/Stats.jsx` |
| 2 | Add a violation type selector (checkbox group) so police can toggle which types appear on the forecast chart. | `pages/Stats.jsx` |
| 3 | Show "Insufficient data" empty state for types with fewer than 7 days. Show "Forecast based on X days of data" subtitle under the chart. | `pages/Stats.jsx` |

---

## Feature 4 — Natural Language Violation Search

**What it does:** Police type plain English queries like *"all bike helmet violations in the last 7 days"* or *"overdue fines above 2000 rupees"*. Claude converts this to structured filter JSON which is passed to the existing filter logic — no changes to the underlying query system.

**Estimated time:** ~2 days  
**New dependencies:** `httpx`, Anthropic API key (reuses Feature 2 setup)

### Backend

| Step | What to do | File |
|---|---|---|
| 1 | Create `parse_nl_query(query_text)` function. Sends text to Anthropic API with a system prompt instructing it to return ONLY a JSON object with filter keys matching existing API params: `plate`, `violation_type`, `vehicle_type`, `status`, `from_date`, `to_date`, `min_amount`, `max_amount`. Parse and validate the JSON response. | `services/nl_search.py` *(new)* |
| 2 | Add `POST /violations/search` endpoint. Accepts `{"query": "..."}`, calls `parse_nl_query()`, passes resulting filters to existing violations query function. Returns violations AND the parsed filters so the frontend can show what was understood. | `api/violations.py` |
| 3 | Add `POST /fines/search` endpoint with the same pattern, using fines-domain filter keys. | `api/fines.py` |
| 4 | Handle invalid queries gracefully — if Claude returns non-JSON or empty filters, return `422` with a helpful error message like "Could not understand query — try being more specific." | `services/nl_search.py` |

### Frontend

| Step | What to do | File |
|---|---|---|
| 1 | Add a search bar at the top of the Violations page (above the filter dropdowns). Text input with a search icon and placeholder *"Try: bikes without helmets this week"*. On submit, calls `POST /violations/search` and replaces table results. | `pages/Violations.jsx` |
| 2 | Show a "Searched for:" row below the search bar with parsed filter chips (e.g. `type: NO_HELMET · vehicle: Bike · last 7 days`). Each chip has an X to remove it individually. | `pages/Violations.jsx`, `components/FilterChip.jsx` *(new)* |
| 3 | Add the same NL search bar to the Fines page. | `pages/Fines.jsx` |
| 4 | Show a loading shimmer on the search bar while the AI is parsing the query. | `pages/Violations.jsx` |

### Prompt structure (for `nl_search.py`)

```
System: You are a filter parser for a traffic violation system.
        Convert the user's query into a JSON filter object.
        Respond ONLY with valid JSON. No preamble, no markdown.
        
        Available filter keys:
        - plate (string, partial match)
        - violation_type (one of: NO_HELMET, SIGNAL_JUMP, WRONG_WAY, NO_SEATBELT, SPEEDING, OVERLOAD)
        - vehicle_type (one of: Car, Bike, Truck, Bus)
        - status (one of: resolved, unresolved)
        - from_date (ISO date string)
        - to_date (ISO date string)
        - min_amount (number, rupees)
        - max_amount (number, rupees)
        
        Only include keys that are clearly mentioned. Omit the rest.
        Today's date: {today}

User: {query_text}
```

---

## Feature 5 — Anomaly Detection on Violation Patterns

**What it does:** Automatically detects unusual spikes in violation counts — e.g. *"Signal jump violations up 300% today vs last week average"*. Uses Z-score statistical anomaly detection on 30 days of history. Results shown as an AI Alerts panel on the police dashboard.

**Estimated time:** ~2 days  
**New dependencies:** `numpy` (reuses Feature 3 setup)

### Backend

| Step | What to do | File |
|---|---|---|
| 1 | Create `detect_anomalies()` function. For each violation type, query the last 30 days of daily counts. Compute rolling mean and standard deviation using numpy. Flag today's count as anomalous if Z-score > 2.0. Return list of anomalies with: `type`, `today_count`, `baseline_mean`, `percent_change`, `severity` (warning if Z>2.0, critical if Z>3.0). | `services/anomaly_detector.py` *(new)* |
| 2 | Add `GET /stats/anomalies` endpoint. Calls anomaly detector and returns the anomaly list. Accepts optional `location` filter for future camera location support. | `api/stats.py` |
| 3 | *(Optional)* Add an hourly APScheduler job that runs anomaly detection and stores persistent alerts to a new `anomaly_alerts` table so they survive page refresh. Skip for demo — computing on request is sufficient. | `models/alert.py` *(new)*, `main.py` |
| 4 | Handle cold-start: if fewer than 7 days of data exist for a violation type, skip it. Return `[]` for no anomalies rather than crashing. | `services/anomaly_detector.py` |

### Frontend

| Step | What to do | File |
|---|---|---|
| 1 | Add "AI Alerts" panel to the top of the Dashboard page (police only). Polls `/stats/anomalies` every 60 seconds. Each anomaly shown as a colored alert row: *"NO_HELMET violations up 240% today (18 vs avg 5.3)"*. | `pages/Dashboard.jsx`, `components/AnomalyAlert.jsx` *(new)* |
| 2 | Color-code alerts: amber for warning (Z > 2.0), red for critical (Z > 3.0). Each alert is dismissable with an X (store dismissed IDs in `localStorage`). | `components/AnomalyAlert.jsx` |
| 3 | Add a compact red dot badge to the Stats sidebar nav item showing the count of active anomalies. | `App.jsx` or sidebar component |

---

## New Files Summary

| File | Feature |
|---|---|
| `backend/app/services/risk_scorer.py` | Feature 1 |
| `backend/app/services/dispute_ai.py` | Feature 2 |
| `backend/app/services/trend_predictor.py` | Feature 3 |
| `backend/app/services/nl_search.py` | Feature 4 |
| `backend/app/services/anomaly_detector.py` | Feature 5 |
| `frontend/src/components/RiskBadge.jsx` | Feature 1 |
| `frontend/src/components/FilterChip.jsx` | Feature 4 |
| `frontend/src/components/AnomalyAlert.jsx` | Feature 5 |

## Modified Files Summary

| File | Features |
|---|---|
| `backend/app/models/vehicle_registry.py` | Feature 1 |
| `backend/app/models/fine.py` | Feature 2 |
| `backend/app/api/violations.py` | Features 1, 4 |
| `backend/app/api/fines.py` | Features 2, 4 |
| `backend/app/api/processing.py` | Feature 1 |
| `backend/app/api/stats.py` | Features 1, 3, 5 |
| `backend/app/schemas/base.py` | Features 1, 2 |
| `frontend/src/pages/Violations.jsx` | Features 1, 4 |
| `frontend/src/pages/Fines.jsx` | Features 2, 4 |
| `frontend/src/pages/Stats.jsx` | Features 1, 3 |
| `frontend/src/pages/Dashboard.jsx` | Feature 5 |
| `frontend/src/App.jsx` | Feature 5 |
| `requirements.txt` | Features 2, 3, 4, 5 |
| `.env` / `.env.example` | Features 2, 4 |
| `alembic/versions/` | Features 1, 2 |

---

*Generated for: Intelligent Traffic Violation Detection System*  
*Project type: College freelance project*
