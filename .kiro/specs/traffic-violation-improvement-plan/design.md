# Design Document: Traffic Violation Detection System — Improvement Plan

## Overview

This document describes the technical design for the structured improvement plan of the Intelligent Traffic Violation Detection System. The system is a college project built with FastAPI, SQLite, React + Vite + Tailwind, YOLOv8, and EasyOCR.

The improvements span five areas:
1. **Critical bug fixes** — asyncio crash, hardcoded fines, secret key exposure, filepath leak
2. **Real AI detection with Vehicle Registry** — EasyOCR integration, VehicleRegistry table, plate-to-owner linkage, fine assignment
3. **User and fine management** — dispute workflow, PDF receipts, manual violation entry, fine config UI, admin user management
4. **Backend hardening** — rate limiting, pagination, search/filter, stats endpoint, video validation, requirements.txt
5. **Frontend polish** — React Router fix, toast system, skeleton loaders, mobile sidebar, WebSocket violation events

The system runs on Windows via `run_demo.bat`, uses SQLite exclusively, and has no Docker or email dependencies.

---

## Architecture

```mermaid
graph TB
    subgraph Frontend ["Frontend (React + Vite + Tailwind)"]
        UI[Pages & Components]
        WS_CLIENT[WebSocket Client]
        TOAST[Toast System]
        SKELETON[Skeleton Loaders]
    end

    subgraph Backend ["Backend (FastAPI)"]
        API[REST API Routers]
        WS_SERVER[WebSocket Manager]
        BG_TASK[Background Task]
        RATE_LIMIT[Rate Limiter - slowapi]
    end

    subgraph Services ["Detection Services"]
        YOLO[YOLOv8 Detector]
        PLATE[EasyOCR PlateReader]
        HELMET[Helmet Classifier - optional]
    end

    subgraph DB ["SQLite Database"]
        USERS[users]
        VIOLATIONS[violations]
        FINES[fines]
        FINE_CONFIG[fine_config]
        VEHICLE_REG[vehicle_registry]
        VIDEOS[uploaded_videos]
    end

    UI -->|HTTP + JWT| API
    WS_CLIENT <-->|ws://| WS_SERVER
    API --> BG_TASK
    BG_TASK --> YOLO
    YOLO --> PLATE
    YOLO --> HELMET
    BG_TASK -->|thread-safe dispatch| WS_SERVER
    API --> DB
    BG_TASK --> DB
    RATE_LIMIT --> API
```

### Key Architectural Decisions

**asyncio fix**: The background task runs in a thread pool (FastAPI's default for `BackgroundTasks`). The existing `asyncio.run()` call crashes because the thread may already have a running event loop. The fix is to capture the main event loop at startup and use `asyncio.run_coroutine_threadsafe(coro, loop)` to dispatch WebSocket broadcasts from the background thread. This is the correct thread-safe pattern for this scenario.

**Session lifecycle**: The background task must create its own `SessionLocal()` instance rather than reusing the request-scoped session, which is closed when the request completes. The task opens a session, does all work, and closes it in a `finally` block.

**VehicleRegistry as RTO database**: A new `vehicle_registry` table acts as a mock Road Transport Office database. Plate lookup is case-insensitive. Violations are marked `resolved` or `unresolved` based on whether the detected plate matches a registry entry.

**Overdue status computed at read time**: The `payment_status` field in the DB only stores `"unpaid"` or `"paid"`. The `"overdue"` value is computed in the Pydantic response schema by comparing `due_date` against `datetime.utcnow()`. This avoids the need for a background job to update statuses.

**Rate limiting**: `slowapi` (a FastAPI-compatible wrapper around `limits`) provides in-process rate limiting with a memory store. No Redis required.

**PDF generation**: `reportlab` generates PDF receipts in-memory and streams them as a `StreamingResponse` with `Content-Type: application/pdf`.

---

## Components and Interfaces

### Backend Routers

| Router | Prefix | New Endpoints Added |
|--------|--------|---------------------|
| `auth.py` | `/auth` | Rate limit on `POST /login`; add `license_plate` to register/update |
| `violations.py` | `/violations` | `GET /unresolved`, `POST /manual`, `PUT /{id}/resolve` |
| `fines.py` | `/fines` | `POST /{id}/dispute`, `PUT /{id}/dispute/accept`, `PUT /{id}/dispute/reject`, `GET /{id}/receipt` |
| `stats.py` (new) | `/stats` | `GET /` |
| `fine_config.py` (new) | `/fine-config` | `GET /`, `PUT /{violation_type}` |
| `admin.py` (new) | `/admin` | `GET /users`, `PUT /users/{id}/deactivate` |
| `videos.py` | `/videos` | File size/duration validation on upload |
| `processing.py` | (internal) | Fixed asyncio + session lifecycle |
| `websockets.py` | `/ws` | Violation event broadcast |

### Frontend Pages

| Page | Route | Role Access |
|------|-------|-------------|
| Login | `/login` | Public |
| Register | `/register` | Public |
| Dashboard | `/` | All |
| Violations | `/violations` | All (filtered by role) |
| Fines | `/fines` | All (filtered by role) |
| Stats | `/stats` | Police only |
| Fine Config | `/fine-config` | Police only |
| Admin Users | `/admin/users` | Police only |

### WebSocket Message Protocol

All messages are JSON with a `type` field:

```json
// Frame update
{ "type": "frame", "data": "<base64-encoded-jpeg>" }

// Violation detected
{
  "type": "violation",
  "violation_id": 42,
  "violation_type": "NO_HELMET",
  "vehicle_type": "Bike",
  "license_plate": "MH12AB1234",
  "confidence_score": 0.87,
  "timestamp": "2024-01-15T10:30:00Z"
}

// Processing complete
{ "type": "status", "data": "completed" }
```

### Pagination Response Schema

All paginated endpoints return:

```json
{
  "items": [...],
  "total": 150,
  "page": 1,
  "page_size": 20,
  "total_pages": 8
}
```

---

## Data Models

### Updated `Violation` Model

```python
class Violation(Base):
    __tablename__ = "violations"
    id = Column(Integer, primary_key=True, index=True)
    vehicle_type = Column(String, index=True)
    video_id = Column(Integer, ForeignKey("uploaded_videos.id"), nullable=True)
    timestamp = Column(DateTime(timezone=True), server_default=func.now())
    type = Column(String, index=True)
    confidence_score = Column(Float)
    screenshot_path = Column(String, nullable=True)
    license_plate = Column(String, nullable=True, index=True)  # NEW
    status = Column(String, default="unresolved", index=True)  # NEW: "resolved" | "unresolved"
    notes = Column(String, nullable=True)  # NEW: for manual entries
```

### Updated `Fine` Model

```python
class Fine(Base):
    __tablename__ = "fines"
    id = Column(Integer, primary_key=True, index=True)
    violation_id = Column(Integer, ForeignKey("violations.id"), unique=True)
    amount = Column(Float)
    payment_status = Column(String, default="unpaid")  # "unpaid" | "paid"
    receipt_number = Column(String, nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=True)  # NEW: violation.timestamp + 30 days
    dispute_status = Column(String, nullable=True)  # NEW: null | "pending" | "accepted" | "rejected"
    dispute_reason = Column(String, nullable=True)  # NEW
```

The `FineResponse` Pydantic schema computes `payment_status` as `"overdue"` when `due_date < now` and stored status is `"unpaid"`.

### Updated `User` Model

```python
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, default="citizen")  # "citizen" | "police"
    vehicle_type = Column(String, nullable=True)
    is_active = Column(Boolean, default=True)
    license_plate = Column(String, nullable=True, index=True)  # NEW
```

### New `VehicleRegistry` Model

```python
class VehicleRegistry(Base):
    __tablename__ = "vehicle_registry"
    id = Column(Integer, primary_key=True, index=True)
    license_plate = Column(String, unique=True, index=True)
    owner_name = Column(String)
    phone = Column(String)
    address = Column(String)
    vehicle_type = Column(String)  # "Car" | "Bike" | "Truck"
```

### `FineConfig` Model (existing, unchanged)

```python
class FineConfig(Base):
    __tablename__ = "fine_config"
    id = Column(Integer, primary_key=True, index=True)
    violation_type = Column(String, unique=True, index=True)
    fine_amount = Column(Float)
```

### Alembic Migration

A single migration file adds:
- `vehicle_registry` table (all columns above)
- `violations.license_plate` column (String, nullable)
- `violations.status` column (String, default `"unresolved"`)
- `violations.notes` column (String, nullable)
- `fines.due_date` column (DateTime, nullable)
- `fines.dispute_status` column (String, nullable)
- `fines.dispute_reason` column (String, nullable)
- `users.license_plate` column (String, nullable)

---

## Detection Pipeline Design

### Updated `yolo_detector.py` Flow

```mermaid
sequenceDiagram
    participant BG as BackgroundTask
    participant YOLO as YOLOv8
    participant PLATE as PlateReader
    participant HELMET as HelmetClassifier
    participant DB as SQLite
    participant WS as WebSocketManager

    BG->>DB: Open dedicated SessionLocal()
    loop For each frame (stride=5)
        BG->>YOLO: predict(frame)
        YOLO-->>BG: boxes, classes, confidences
        loop For each vehicle box
            BG->>PLATE: extract_license_plate(crop)
            PLATE-->>BG: plate_string (or "")
            alt vehicle_type == "Bike"
                BG->>HELMET: classify(rider_crop)
                HELMET-->>BG: NO_HELMET / OK
            end
            alt violation detected
                BG->>DB: INSERT Violation (with license_plate)
                BG->>DB: SELECT VehicleRegistry WHERE plate = ?
                BG->>DB: INSERT Fine (amount from FineConfig)
                BG->>WS: run_coroutine_threadsafe(broadcast violation)
            end
        end
        BG->>WS: run_coroutine_threadsafe(broadcast frame)
    end
    BG->>DB: UPDATE video.status = "completed"
    BG->>WS: run_coroutine_threadsafe(broadcast status:completed)
    BG->>DB: session.close()
```

### asyncio Fix Detail

```python
# In main.py at startup:
import asyncio
_main_loop: asyncio.AbstractEventLoop = None

@app.on_event("startup")
async def startup():
    global _main_loop
    _main_loop = asyncio.get_event_loop()

# In process_video_task (runs in thread):
def _broadcast_sync(coro):
    future = asyncio.run_coroutine_threadsafe(coro, _main_loop)
    future.result(timeout=5)  # block until sent, with timeout
```

### PlateReader Integration

`plate_reader.py` is already implemented. Integration into `yolo_detector.py`:

```python
from backend.app.services.plate_reader import extract_license_plate

# Inside p_process_frame, after getting a vehicle box:
x1, y1, x2, y2 = map(int, box.xyxy[0])
crop = frame[y1:y2, x1:x2]
try:
    plate = extract_license_plate(crop)
except Exception as e:
    logger.warning(f"PlateReader error: {e}")
    plate = ""
```

### FineConfig Lookup

```python
def _get_fine_amount(db: Session, violation_type: str) -> float:
    config = db.query(FineConfig).filter(
        FineConfig.violation_type == violation_type
    ).first()
    if config is None:
        logger.warning(f"No FineConfig for {violation_type}, using default 500.0")
        return 500.0
    return config.fine_amount
```

### VehicleRegistry Lookup (case-insensitive)

```python
from sqlalchemy import func

def lookup_registry(db: Session, plate: str):
    return db.query(VehicleRegistry).filter(
        func.upper(VehicleRegistry.license_plate) == plate.upper()
    ).first()
```

---

## Error Handling

| Scenario | HTTP Status | Message |
|----------|-------------|---------|
| SECRET_KEY not set at startup | Startup error | `"SECRET_KEY environment variable is not set"` |
| License plate not in VehicleRegistry (registration) | 404 | `"License plate not found in vehicle registry"` |
| Dispute on paid fine | 400 | `"Cannot dispute a paid fine"` |
| Duplicate dispute | 409 | `"A dispute is already pending for this fine"` |
| Receipt for unpaid fine | 400 | `"Receipt is only available for paid fines"` |
| Receipt for another citizen's fine | 403 | `"Not authorized to access this receipt"` |
| File > 500 MB | 413 | `"File size exceeds the 500 MB limit"` |
| Video > 30 minutes | 422 | `"Video duration exceeds the 30-minute limit"` |
| Rate limit exceeded | 429 | `"Too many requests, please try again later"` |
| Deactivated user login | 403 | `"Account is deactivated"` |
| Citizen accessing police-only endpoint | 403 | `"Not enough permissions"` |
| PlateReader exception (non-fatal) | — | Log warning, continue with `plate = ""` |
| Background task exception | — | Set `video.status = "failed: {error}"`, close session |

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: FineConfig lookup determines fine amount

*For any* violation type that exists in the FineConfig table, when a Fine is created for a Violation of that type, the Fine's amount should equal the FineConfig entry's `fine_amount` for that type.

**Validates: Requirements 2.1, 2.4**

---

### Property 2: FineConfig update propagates to new fines

*For any* violation type, after updating its FineConfig entry to a new amount, all subsequently created fines of that type should have the new amount.

**Validates: Requirements 2.4**

---

### Property 3: PlateReader output is alphanumeric or empty

*For any* image passed to `extract_license_plate`, the returned string should contain only alphanumeric characters (A-Z, 0-9) or be an empty string.

**Validates: Requirements 7.2**

---

### Property 4: Violation license_plate stores PlateReader result

*For any* frame where a vehicle is detected and PlateReader returns a string `p`, the created Violation record's `license_plate` field should equal `p`.

**Validates: Requirements 7.5**

---

### Property 5: VehicleRegistry lookup is case-insensitive

*For any* license plate string `p` stored in VehicleRegistry, querying with `p.upper()`, `p.lower()`, or any mixed-case variant should return the same registry entry.

**Validates: Requirements 8.4**

---

### Property 6: Citizen fine list is filtered by linked plate

*For any* authenticated Citizen with a linked `license_plate`, all fines returned by `GET /fines` should have associated Violations whose `license_plate` exactly matches the Citizen's linked plate.

**Validates: Requirements 9.4**

---

### Property 7: VehicleRegistry lookup determines violation status

*For any* Violation created with a non-empty `license_plate`:
- If the plate exists in VehicleRegistry, the Violation's `status` should be `"resolved"` and `vehicle_type` should match the registry entry.
- If the plate does not exist in VehicleRegistry, the Violation's `status` should be `"unresolved"`.

**Validates: Requirements 10.2, 10.3**

---

### Property 8: Unresolved violations endpoint returns only unresolved records in descending order

*For any* set of Violations in the database, `GET /violations/unresolved` should return exactly the subset with `status == "unresolved"`, ordered by `timestamp` descending.

**Validates: Requirements 11.2**

---

### Property 9: Manual resolve updates vehicle_type from VehicleRegistry

*For any* unresolved Violation, when a PoliceOfficer calls `PUT /violations/{id}/resolve` with a plate that exists in VehicleRegistry, the Violation's `vehicle_type` should be updated to match the registry entry's `vehicle_type`.

**Validates: Requirements 11.4**

---

### Property 10: Violation WebSocket broadcast contains all required fields

*For any* Violation created during a ProcessingSession, the WebSocket message broadcast to connected clients should be of type `"violation"` and contain all of: `violation_id`, `type`, `vehicle_type`, `license_plate`, `confidence_score`, and `timestamp`.

**Validates: Requirements 12.1, 12.2**

---

### Property 11: Fine due_date is 30 days after violation timestamp

*For any* Fine created, its `due_date` should equal the associated Violation's `timestamp` plus exactly 30 days.

**Validates: Requirements 14.1**

---

### Property 12: Overdue status is computed at read time, not stored

*For any* Fine where `due_date < now` and stored `payment_status == "unpaid"`, the API response should return `payment_status` as `"overdue"`. After reading, the stored value in the database should still be `"unpaid"`.

**Validates: Requirements 14.3, 14.4**

---

### Property 13: Dispute submission sets status to pending

*For any* Fine with `payment_status != "paid"` and no existing pending dispute, submitting `POST /fines/{id}/dispute` should set `dispute_status` to `"pending"`.

**Validates: Requirements 15.2**

---

### Property 14: Dispute accept sets both dispute and payment status

*For any* Fine with `dispute_status == "pending"`, when a PoliceOfficer calls `PUT /fines/{id}/dispute/accept`, the Fine's `dispute_status` should become `"accepted"` and `payment_status` should become `"waived"`.

**Validates: Requirements 15.5**

---

### Property 15: Dispute reject only changes dispute_status

*For any* Fine with `dispute_status == "pending"` and a given `payment_status`, when a PoliceOfficer calls `PUT /fines/{id}/dispute/reject`, the Fine's `dispute_status` should become `"rejected"` and `payment_status` should remain unchanged.

**Validates: Requirements 15.6**

---

### Property 16: Fine Config validation rejects non-positive amounts

*For any* input value that is zero or negative, the Fine Config update form should reject the submission and display a validation error without sending a request to the backend.

**Validates: Requirements 16.4**

---

### Property 17: PDF receipt contains all required fields

*For any* paid Fine, the PDF generated by `GET /fines/{id}/receipt` should contain: receipt number, fine amount, violation type, vehicle license plate, payment date, and a system-generated reference.

**Validates: Requirements 17.1**

---

### Property 18: Manual violation creates fine with correct FineConfig amount

*For any* manual violation submitted via `POST /violations/manual`, an associated Fine should be automatically created with an amount matching the FineConfig entry for that violation type (or 500.0 if no config exists).

**Validates: Requirements 18.4**

---

### Property 19: Stats aggregations match actual data

*For any* state of the database, the values returned by `GET /stats` (total violations, total fines, total collected, breakdowns by type/vehicle/status) should match the actual counts and sums computed by querying the underlying tables.

**Validates: Requirements 20.2**

---

### Property 20: Paginated response structure is always correct

*For any* `page` and `page_size` combination on `GET /violations` or `GET /fines`, the response should contain `items`, `total`, `page`, `page_size`, and `total_pages` where `total_pages == ceil(total / page_size)` and `len(items) <= page_size`.

**Validates: Requirements 23.2**

---

### Property 21: Filter parameters restrict results to matching records

*For any* filter parameter applied to `GET /violations` or `GET /fines`, every record in the returned `items` list should satisfy the filter condition (e.g., if `license_plate=MH12` is provided, all returned violations should have a `license_plate` containing `MH12`).

**Validates: Requirements 24.1, 24.2, 24.3**

---

### Property 22: Date range filter restricts stats aggregations

*For any* `date_from` and `date_to` range provided to `GET /stats`, all aggregated values should reflect only Violations and Fines created within that range.

**Validates: Requirements 25.2**

---

### Property 23: Toast appears for every API success and failure

*For any* API call that succeeds, a green success toast should appear. *For any* API call that fails, a red error toast should appear containing the backend error message.

**Validates: Requirements 28.2, 28.3**

---

### Property 24: User deactivation prevents authentication

*For any* User account, after calling `PUT /admin/users/{id}/deactivate`, any subsequent login attempt with that user's credentials should return HTTP 403.

**Validates: Requirements 29.3, 29.4**

---

### Property 25: Admin users endpoint never exposes password_hash

*For any* response from `GET /admin/users`, no user object in the returned list should contain a `password_hash` field.

**Validates: Requirements 29.5**

---

## Testing Strategy

### Dual Testing Approach

Both unit tests and property-based tests are required. They are complementary:
- Unit tests catch concrete bugs with specific inputs and verify integration points
- Property-based tests verify universal correctness across many generated inputs

### Property-Based Testing

**Library**: `hypothesis` (Python) for backend, `fast-check` (npm) for frontend.

Each property test runs a minimum of 100 iterations. Tests are tagged with a comment referencing the design property:

```python
# Feature: traffic-violation-improvement-plan, Property 1: FineConfig lookup determines fine amount
@given(violation_type=st.sampled_from(["NO_HELMET", "SIGNAL_JUMP", "WRONG_WAY", "NO_SEATBELT"]))
@settings(max_examples=100)
def test_fine_amount_from_config(violation_type):
    ...
```

```typescript
// Feature: traffic-violation-improvement-plan, Property 16: Fine Config validation rejects non-positive amounts
test("fine config rejects non-positive amounts", () => {
  fc.assert(fc.property(
    fc.oneof(fc.constant(0), fc.float({ max: 0 }), fc.integer({ max: -1 })),
    (amount) => { ... }
  ), { numRuns: 100 });
});
```

### Unit Tests

Unit tests focus on:
- Specific examples: seeded FineConfig values (Req 2.3), VehicleRegistry seed count (Req 8.2), VideoUploadResponse schema (Req 3.1/3.2)
- Integration points: background task session lifecycle (Req 1.1–1.4), asyncio dispatch (Req 1.2)
- Error conditions: dispute on paid fine (Req 15.3), duplicate dispute (Req 15.4), receipt for unpaid fine (Req 17.3), rate limit (Req 21.1), file size rejection (Req 22.1/22.2)
- Auth: SECRET_KEY missing at startup (Req 4.2), deactivated user login (Req 29.4)
- Frontend: sidebar uses `<Link>` not `<a>` (Req 5.1), skeleton loaders render during loading (Req 27.1), mobile sidebar closes on navigation (Req 26.3)

### Test File Layout

```
backend/
  tests/
    test_fine_config.py       # Properties 1, 2; unit tests for Req 2.3
    test_plate_reader.py      # Properties 3, 4
    test_vehicle_registry.py  # Properties 5, 6, 7
    test_violations.py        # Properties 8, 9, 10
    test_fines.py             # Properties 11–15, 17, 18
    test_stats.py             # Properties 19, 22
    test_pagination.py        # Properties 20, 21
    test_auth.py              # Unit tests for Req 4, 21, 29
    test_admin.py             # Properties 24, 25
    test_background_task.py   # Unit tests for Req 1
    test_video_upload.py      # Unit tests for Req 3, 22

frontend/
  src/
    __tests__/
      FineConfig.test.jsx     # Property 16; unit tests for Req 16
      Toast.test.jsx          # Property 23; unit tests for Req 28
      Sidebar.test.jsx        # Unit tests for Req 5, 26
      Violations.test.jsx     # Unit tests for Req 6, 27
      AdminUsers.test.jsx     # Unit tests for Req 29
```
