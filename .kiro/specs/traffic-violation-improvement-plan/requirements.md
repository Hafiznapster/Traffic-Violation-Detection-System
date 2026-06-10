# Requirements Document

## Introduction

This document defines the requirements for a structured improvement plan for the Intelligent Traffic Violation Detection System — a college project built with FastAPI, React + Vite + Tailwind, YOLOv8, EasyOCR, and SQLite.

The system currently detects traffic violations from uploaded videos using YOLOv8, but has several critical bugs (live feed crashes, hardcoded fines, fake UI data), no real plate-to-owner linkage, and a dead EasyOCR integration. This plan addresses all of these issues across five phases: critical bug fixes, real AI detection with a Vehicle Registry (Option 2), user and fine management, backend hardening, and frontend polish.

## Glossary

- **System**: The full Intelligent Traffic Violation Detection System (backend + frontend).
- **Backend**: The FastAPI application serving the REST API and WebSocket endpoints.
- **Frontend**: The React + Vite + Tailwind single-page application.
- **Detector**: The YOLOv8-based service (`yolo_detector.py`) that processes video frames.
- **PlateReader**: The EasyOCR-based service (`plate_reader.py`) that extracts text from license plate crops.
- **VehicleRegistry**: A database table acting as an RTO (Road Transport Office) database, mapping license plates to owner details.
- **Violation**: A detected traffic infraction record stored in the `violations` table.
- **Fine**: A monetary penalty record linked to a Violation, stored in the `fines` table.
- **FineConfig**: A database table storing the fine amount per violation type, replacing hardcoded values.
- **User**: A registered application account with role `citizen` or `police`.
- **Citizen**: A User with role `citizen` who can view and pay their own fines.
- **PoliceOfficer**: A User with role `police` who can manage violations, fines, and system configuration.
- **UnresolvedViolation**: A Violation whose detected license plate does not match any VehicleRegistry entry.
- **DisputeWorkflow**: The process by which a Citizen flags a fine for review and a PoliceOfficer accepts or rejects it.
- **WebSocketManager**: The server-side connection manager that broadcasts real-time events to connected clients.
- **BackgroundTask**: A FastAPI background task that runs video processing outside the request/response cycle.
- **ProcessingSession**: A single run of video processing for one uploaded video.

---

## Requirements

### Requirement 1: Fix Background Task Asyncio and DB Session Lifecycle

**User Story:** As a PoliceOfficer, I want video processing to run reliably without crashing, so that I can process uploaded videos without restarting the server.

#### Acceptance Criteria

1. WHEN a video processing BackgroundTask is started, THE Backend SHALL execute all database operations using a dedicated SQLAlchemy session created inside the task function, not the request-scoped session passed from the route handler.
2. WHEN a video processing BackgroundTask needs to broadcast a WebSocket message, THE Backend SHALL use `asyncio.get_event_loop().run_until_complete()` or a thread-safe coroutine dispatch mechanism instead of `asyncio.run()`, to avoid creating a new event loop in a thread that already has one.
3. WHEN a video processing BackgroundTask raises an unhandled exception, THE Backend SHALL catch the exception, set the video status to `"failed"`, commit the status update, and close the dedicated session before the task exits.
4. WHEN a video processing BackgroundTask completes successfully, THE Backend SHALL close the dedicated session before the task exits.

---

### Requirement 2: Replace Hardcoded Fine Amounts with FineConfig Lookup

**User Story:** As a PoliceOfficer, I want fine amounts to be driven by the database, so that I can adjust penalty values without modifying source code.

#### Acceptance Criteria

1. WHEN the Detector creates a Fine record for a detected Violation, THE Backend SHALL query the `FineConfig` table using the violation type as the lookup key to determine the fine amount.
2. IF no FineConfig entry exists for a given violation type, THEN THE Backend SHALL use a default fine amount of 500.0 and log a warning.
3. THE `setup_db.py` script SHALL seed the `fine_config` table with at least the following entries: `NO_HELMET` → 1000.0, `SIGNAL_JUMP` → 2000.0, `WRONG_WAY` → 1500.0, `NO_SEATBELT` → 500.0.
4. WHEN a PoliceOfficer updates a FineConfig entry via the API, THE Backend SHALL persist the new amount and apply it to all subsequently created fines of that type.

---

### Requirement 3: Remove Filepath from Video Upload Response

**User Story:** As a security-conscious developer, I want the video upload API response to omit the server-side file path, so that internal directory structure is not exposed to clients.

#### Acceptance Criteria

1. WHEN a video upload succeeds, THE Backend SHALL return a response containing the video `id`, `original_filename`, `status`, and `upload_timestamp` fields only.
2. THE Backend SHALL exclude the `filepath` field from the `VideoUploadResponse` Pydantic schema.

---

### Requirement 4: Move SECRET_KEY to Environment Variable

**User Story:** As a developer, I want the JWT secret key to be loaded from an environment variable, so that the secret is not committed to source control.

#### Acceptance Criteria

1. THE Backend SHALL read the `SECRET_KEY` value from an environment variable named `SECRET_KEY` at application startup.
2. IF the `SECRET_KEY` environment variable is not set, THEN THE Backend SHALL raise a startup error with a descriptive message and refuse to start.
3. THE Backend SHALL include a `.env.example` file at the project root containing `SECRET_KEY=your-secret-key-here` as a placeholder.
4. THE Backend SHALL load environment variables from a `.env` file using `python-dotenv` when present.

---

### Requirement 5: Fix Frontend Navigation to Use React Router Links

**User Story:** As a Citizen or PoliceOfficer, I want sidebar navigation to work correctly without full page reloads, so that the app behaves as a single-page application.

#### Acceptance Criteria

1. THE Frontend SHALL replace all `<a href="...">` anchor tags in the sidebar navigation component with React Router `<Link to="...">` components.
2. WHEN a user clicks a sidebar navigation item, THE Frontend SHALL navigate to the target route without triggering a full browser page reload.

---

### Requirement 6: Replace Fake Alert Overlay with Real WebSocket Violation Events

**User Story:** As a PoliceOfficer monitoring a live feed, I want violation alerts to reflect actual detections, so that the overlay shows real data instead of random noise.

#### Acceptance Criteria

1. THE Frontend SHALL remove all `Math.random()`-based logic used to simulate violation alert overlays.
2. WHEN the Frontend receives a WebSocket message of type `"violation"`, THE Frontend SHALL display the violation details (type, vehicle type, license plate, confidence score) in the alert overlay.
3. WHEN the Frontend receives a WebSocket message of type `"frame"`, THE Frontend SHALL update the live video canvas with the annotated frame.
4. WHEN the Frontend receives a WebSocket message of type `"status"` with value `"completed"`, THE Frontend SHALL display a processing-complete notification and stop the alert overlay.

---

### Requirement 7: Integrate PlateReader into the Detection Pipeline

**User Story:** As a PoliceOfficer, I want the system to automatically read license plates from detected vehicles, so that violations can be linked to specific registered owners.

#### Acceptance Criteria

1. WHEN the Detector identifies a vehicle bounding box in a frame, THE Backend SHALL crop the bounding box region from the frame and pass it to the PlateReader service.
2. WHEN the PlateReader processes a cropped image, THE Backend SHALL return the cleaned alphanumeric plate string, or an empty string if no text is detected.
3. WHEN the PlateReader raises an exception during OCR, THE Backend SHALL catch the exception, log the error, and continue processing the frame without crashing the ProcessingSession.
4. THE Violation model SHALL include a `license_plate` field of type `String`, nullable, to store the OCR result.
5. WHEN a Violation is created, THE Backend SHALL store the PlateReader result in the `license_plate` field of the Violation record.

---

### Requirement 8: Add VehicleRegistry Table and Seed Data

**User Story:** As a system administrator, I want a Vehicle Registry table that maps license plates to owner details, so that detected plates can be linked to real owners.

#### Acceptance Criteria

1. THE Backend SHALL define a `VehicleRegistry` SQLAlchemy model with the following fields: `id` (Integer, primary key), `license_plate` (String, unique, indexed), `owner_name` (String), `phone` (String), `address` (String), `vehicle_type` (String).
2. THE `setup_db.py` script SHALL seed the `vehicle_registry` table with at least 20 fake entries covering vehicle types `Car`, `Bike`, and `Truck`.
3. THE Backend SHALL create an Alembic migration that adds the `vehicle_registry` table and the `license_plate` column to the `violations` table.
4. WHEN the Backend queries the VehicleRegistry by license plate, THE Backend SHALL perform a case-insensitive exact match.

---

### Requirement 9: Link Citizen Accounts to VehicleRegistry via License Plate

**User Story:** As a Citizen, I want to link my account to my registered vehicle, so that I can see only the fines that belong to my plate.

#### Acceptance Criteria

1. THE User model SHALL include a `license_plate` field of type `String`, nullable, to store the plate number the Citizen has linked.
2. WHEN a Citizen provides a license plate during registration or profile update, THE Backend SHALL verify the plate exists in the VehicleRegistry before accepting it.
3. IF the provided license plate does not exist in the VehicleRegistry, THEN THE Backend SHALL return HTTP 404 with the message `"License plate not found in vehicle registry"`.
4. WHEN a Citizen is authenticated and requests their fines, THE Backend SHALL return only Fine records whose associated Violation has a `license_plate` matching the Citizen's linked plate.
5. IF a Citizen has no linked license plate, THEN THE Backend SHALL return an empty list for fine queries.

---

### Requirement 10: Assign Fines via VehicleRegistry Plate Lookup

**User Story:** As a PoliceOfficer, I want fines to be assigned to the registered owner of a detected plate, so that the correct person is held accountable.

#### Acceptance Criteria

1. WHEN a Violation is created with a non-empty `license_plate`, THE Backend SHALL query the VehicleRegistry for a matching entry.
2. WHEN a matching VehicleRegistry entry is found, THE Backend SHALL set the Violation's `vehicle_type` from the registry entry and mark the Violation as `"resolved"`.
3. WHEN no matching VehicleRegistry entry is found for a detected plate, THE Backend SHALL mark the Violation as `"unresolved"` and add it to the unresolved pool.
4. WHEN a Violation is created with an empty `license_plate`, THE Backend SHALL mark the Violation as `"unresolved"`.

---

### Requirement 11: Unresolved Violations Pool for Police

**User Story:** As a PoliceOfficer, I want to see all violations with unmatched or missing plates, so that I can manually investigate and resolve them.

#### Acceptance Criteria

1. THE Backend SHALL expose a `GET /violations/unresolved` endpoint accessible only to PoliceOfficer users.
2. WHEN a PoliceOfficer requests the unresolved violations list, THE Backend SHALL return all Violation records with status `"unresolved"`, ordered by timestamp descending.
3. THE Backend SHALL expose a `PUT /violations/{violation_id}/resolve` endpoint that allows a PoliceOfficer to manually assign a `license_plate` and update the Violation status to `"resolved"`.
4. WHEN a PoliceOfficer resolves a Violation by assigning a plate, THE Backend SHALL perform a VehicleRegistry lookup and update the Violation's `vehicle_type` accordingly.

---

### Requirement 12: Push Real Violation Events over WebSocket

**User Story:** As a PoliceOfficer monitoring a live feed, I want real-time violation alerts pushed over WebSocket when the Detector finds an infraction, so that I am immediately notified.

#### Acceptance Criteria

1. WHEN the Detector creates a Violation record during a ProcessingSession, THE Backend SHALL broadcast a WebSocket message of type `"violation"` to all clients connected to that video's channel.
2. THE violation WebSocket message SHALL include the fields: `violation_id`, `type`, `vehicle_type`, `license_plate`, `confidence_score`, and `timestamp`.
3. WHEN no clients are connected to a video's WebSocket channel, THE Backend SHALL skip the broadcast without raising an error.

---

### Requirement 13: Integrate Helmet Detection via Two-Stage YOLO

**User Story:** As a PoliceOfficer, I want the system to detect riders without helmets, so that helmet violations are automatically flagged.

#### Acceptance Criteria

1. WHEN the Detector identifies a `Bike` vehicle in a frame, THE Backend SHALL run a second YOLO inference pass on the cropped rider region to classify helmet presence.
2. WHEN the second-stage classifier returns a `NO_HELMET` result with confidence above 0.5, THE Backend SHALL create a Violation record of type `NO_HELMET` for that frame.
3. WHERE a second YOLO model for helmet detection is not available, THE Backend SHALL skip the second-stage pass and log a warning without crashing.

---

### Requirement 14: Add Fine Due Date and Overdue Status

**User Story:** As a Citizen, I want to see when my fine is due, so that I know the deadline for payment.

#### Acceptance Criteria

1. THE Fine model SHALL include a `due_date` field of type `DateTime`, set to 30 days after the Violation timestamp at the time of Fine creation.
2. THE Fine model SHALL include a `payment_status` field that supports the values `"unpaid"`, `"paid"`, and `"overdue"`.
3. WHEN a Citizen or PoliceOfficer requests a Fine record and the current date is past the `due_date` and the status is `"unpaid"`, THE Backend SHALL return the status as `"overdue"` in the response.
4. THE Backend SHALL NOT automatically mutate the stored `payment_status` to `"overdue"` in the database; the overdue status SHALL be computed at read time.

---

### Requirement 15: Violation Dispute Workflow

**User Story:** As a Citizen, I want to dispute a fine I believe is incorrect, so that a PoliceOfficer can review and correct it.

#### Acceptance Criteria

1. THE Fine model SHALL include a `dispute_status` field supporting values `null` (no dispute), `"pending"`, `"accepted"`, and `"rejected"`.
2. WHEN a Citizen submits a dispute for a Fine via `POST /fines/{fine_id}/dispute`, THE Backend SHALL set `dispute_status` to `"pending"` and store an optional `dispute_reason` string.
3. IF the Fine's `payment_status` is `"paid"`, THEN THE Backend SHALL reject the dispute request with HTTP 400 and the message `"Cannot dispute a paid fine"`.
4. IF the Fine already has a `dispute_status` of `"pending"`, THEN THE Backend SHALL reject a second dispute request with HTTP 409 and the message `"A dispute is already pending for this fine"`.
5. WHEN a PoliceOfficer accepts a dispute via `PUT /fines/{fine_id}/dispute/accept`, THE Backend SHALL set `dispute_status` to `"accepted"` and `payment_status` to `"waived"`.
6. WHEN a PoliceOfficer rejects a dispute via `PUT /fines/{fine_id}/dispute/reject`, THE Backend SHALL set `dispute_status` to `"rejected"` and leave `payment_status` unchanged.

---

### Requirement 16: Fine Config Management UI for Police

**User Story:** As a PoliceOfficer, I want a UI page to view and edit fine amounts per violation type, so that I can adjust penalties without touching the database directly.

#### Acceptance Criteria

1. THE Frontend SHALL provide a Fine Config management page accessible only to authenticated PoliceOfficer users.
2. WHEN a PoliceOfficer loads the Fine Config page, THE Frontend SHALL fetch and display all FineConfig entries showing violation type and current fine amount.
3. WHEN a PoliceOfficer submits an updated fine amount for a violation type, THE Frontend SHALL send a `PUT /fine-config/{violation_type}` request and display a success toast on completion.
4. IF the updated fine amount is not a positive number, THEN THE Frontend SHALL display a validation error and not submit the request.

---

### Requirement 17: PDF Receipt Generation on Fine Payment

**User Story:** As a Citizen, I want to download a PDF receipt after paying a fine, so that I have proof of payment.

#### Acceptance Criteria

1. WHEN a Fine is marked as paid, THE Backend SHALL generate a PDF receipt containing: receipt number, fine amount, violation type, vehicle license plate, payment date, and a system-generated reference.
2. THE Backend SHALL expose a `GET /fines/{fine_id}/receipt` endpoint that returns the PDF as a file download with `Content-Type: application/pdf`.
3. IF the Fine's `payment_status` is not `"paid"`, THEN THE Backend SHALL return HTTP 400 with the message `"Receipt is only available for paid fines"`.
4. WHEN a Citizen requests a receipt for a Fine that does not belong to their linked plate, THE Backend SHALL return HTTP 403.

---

### Requirement 18: Police Manual Violation Entry

**User Story:** As a PoliceOfficer, I want to manually add a violation record, so that I can log infractions observed outside of automated video processing.

#### Acceptance Criteria

1. THE Backend SHALL expose a `POST /violations/manual` endpoint accessible only to PoliceOfficer users.
2. WHEN a PoliceOfficer submits a manual violation, THE Backend SHALL accept the fields: `license_plate`, `vehicle_type`, `type` (violation type), `confidence_score` (optional, defaults to 1.0), and `notes` (optional string).
3. WHEN a manual Violation is created, THE Backend SHALL perform a VehicleRegistry lookup on the provided `license_plate` and set the Violation status to `"resolved"` or `"unresolved"` accordingly.
4. WHEN a manual Violation is created, THE Backend SHALL automatically create an associated Fine record using the FineConfig lookup.

---

### Requirement 19: Add requirements.txt

**User Story:** As a developer, I want a `requirements.txt` file listing all Python dependencies, so that the project can be set up on a new machine with a single command.

#### Acceptance Criteria

1. THE Backend SHALL include a `requirements.txt` file at the project root listing all direct Python dependencies with pinned or minimum version constraints.
2. THE `requirements.txt` SHALL include at minimum: `fastapi`, `uvicorn`, `sqlalchemy`, `alembic`, `python-jose`, `passlib`, `python-multipart`, `easyocr`, `opencv-python`, `ultralytics`, `python-dotenv`, `reportlab`.

---

### Requirement 20: Dedicated Stats API Endpoint

**User Story:** As a PoliceOfficer, I want a dedicated stats endpoint that aggregates data at the database level, so that the frontend does not need to fetch all records to compute statistics.

#### Acceptance Criteria

1. THE Backend SHALL expose a `GET /stats` endpoint accessible to authenticated PoliceOfficer users.
2. WHEN a PoliceOfficer requests stats, THE Backend SHALL return the following aggregated values computed via SQL queries: total violations count, total fines count, total fines amount collected (paid only), violations grouped by type, violations grouped by vehicle type, fines grouped by payment status.
3. THE Backend SHALL compute all aggregations in a single database round-trip using SQLAlchemy aggregate functions, not by fetching all rows into Python.

---

### Requirement 21: Rate Limiting on Auth Endpoints

**User Story:** As a security-conscious developer, I want authentication endpoints to be rate-limited, so that brute-force login attempts are mitigated.

#### Acceptance Criteria

1. THE Backend SHALL apply a rate limit of no more than 10 requests per minute per IP address on the `POST /auth/login` endpoint.
2. WHEN a client exceeds the rate limit, THE Backend SHALL return HTTP 429 with the message `"Too many requests, please try again later"`.
3. THE Backend SHALL apply rate limiting using an in-process store compatible with SQLite (no Redis required).

---

### Requirement 22: File Size and Duration Validation on Video Upload

**User Story:** As a PoliceOfficer, I want the system to reject oversized or excessively long videos at upload time, so that the server is not overwhelmed by large files.

#### Acceptance Criteria

1. WHEN a video file is uploaded, THE Backend SHALL reject files larger than 500 MB with HTTP 413 and the message `"File size exceeds the 500 MB limit"`.
2. WHEN a video file is uploaded, THE Backend SHALL reject videos with a duration longer than 30 minutes with HTTP 422 and the message `"Video duration exceeds the 30-minute limit"`.
3. THE Backend SHALL check file size before writing the file to disk.

---

### Requirement 23: Pagination on Violations and Fines APIs

**User Story:** As a Citizen or PoliceOfficer, I want violations and fines lists to be paginated, so that the UI remains responsive with large datasets.

#### Acceptance Criteria

1. THE `GET /violations` and `GET /fines` endpoints SHALL accept `page` (integer, default 1) and `page_size` (integer, default 20, max 100) query parameters.
2. WHEN a paginated request is made, THE Backend SHALL return a response containing: `items` (list of records), `total` (total record count), `page` (current page), `page_size` (records per page), and `total_pages` (computed as ceil(total / page_size)).
3. THE Frontend SHALL display pagination controls on the Violations and Fines pages and fetch the correct page when a user navigates.

---

### Requirement 24: Search and Filter on Violations and Fines Tables

**User Story:** As a PoliceOfficer or Citizen, I want to search and filter the violations and fines tables, so that I can quickly find specific records.

#### Acceptance Criteria

1. THE `GET /violations` endpoint SHALL accept optional query parameters: `license_plate` (partial match), `type` (exact match), `vehicle_type` (exact match), `status` (exact match), `date_from` (ISO date), `date_to` (ISO date).
2. THE `GET /fines` endpoint SHALL accept optional query parameters: `payment_status` (exact match), `date_from` (ISO date), `date_to` (ISO date).
3. WHEN filter parameters are provided, THE Backend SHALL apply them as SQL WHERE clauses and return only matching records.
4. THE Frontend SHALL provide a search/filter bar on the Violations and Fines pages that constructs the appropriate query parameters.

---

### Requirement 25: Date Range Filter on Stats Charts

**User Story:** As a PoliceOfficer, I want to filter the stats dashboard by date range, so that I can analyse trends over specific time periods.

#### Acceptance Criteria

1. THE `GET /stats` endpoint SHALL accept optional `date_from` and `date_to` ISO date query parameters.
2. WHEN date range parameters are provided, THE Backend SHALL restrict all aggregations to Violations and Fines created within the specified range.
3. THE Frontend Stats page SHALL provide a date range picker that updates the stats charts when the range changes.

---

### Requirement 26: Mobile-Responsive Sidebar

**User Story:** As a mobile user, I want the sidebar to collapse on small screens, so that the application is usable on phones and tablets.

#### Acceptance Criteria

1. THE Frontend sidebar SHALL be hidden by default on viewports narrower than 768px.
2. THE Frontend SHALL provide a hamburger menu button visible on viewports narrower than 768px that toggles the sidebar open and closed.
3. WHEN the sidebar is open on a mobile viewport and the user navigates to a new route, THE Frontend SHALL automatically close the sidebar.

---

### Requirement 27: Skeleton Loaders

**User Story:** As a user, I want to see skeleton loading placeholders instead of plain "Loading..." text, so that the UI feels more polished during data fetches.

#### Acceptance Criteria

1. WHILE a data fetch is in progress on the Violations, Fines, or Stats pages, THE Frontend SHALL display skeleton loader components that match the approximate shape of the content being loaded.
2. WHEN the data fetch completes, THE Frontend SHALL replace the skeleton loaders with the actual content.

---

### Requirement 28: Toast Notifications

**User Story:** As a user, I want non-blocking toast notifications for success and error events, so that I am informed of outcomes without disruptive alert dialogs.

#### Acceptance Criteria

1. THE Frontend SHALL replace all `alert()` and `window.alert()` calls with a toast notification component.
2. WHEN an API call succeeds (e.g., fine payment, dispute submission), THE Frontend SHALL display a green success toast with a descriptive message for 3 seconds.
3. WHEN an API call fails, THE Frontend SHALL display a red error toast with the error message returned by the Backend for 5 seconds.
4. THE Frontend SHALL support displaying multiple toasts simultaneously in a stacked layout.

---

### Requirement 29: Admin User Management Page

**User Story:** As a PoliceOfficer with admin privileges, I want a user management page, so that I can view all registered accounts and deactivate problematic ones.

#### Acceptance Criteria

1. THE Frontend SHALL provide a User Management page accessible only to authenticated PoliceOfficer users.
2. WHEN a PoliceOfficer loads the User Management page, THE Frontend SHALL fetch and display all User accounts showing: name, email, role, linked license plate, and active status.
3. WHEN a PoliceOfficer deactivates a User account via `PUT /admin/users/{user_id}/deactivate`, THE Backend SHALL set `is_active` to `false` for that User.
4. WHEN a deactivated User attempts to authenticate, THE Backend SHALL return HTTP 403 with the message `"Account is deactivated"`.
5. THE Backend SHALL expose a `GET /admin/users` endpoint accessible only to PoliceOfficer users that returns all User records excluding `password_hash`.
