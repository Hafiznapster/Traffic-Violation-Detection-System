import cv2
import os
import json
import asyncio
import logging
from datetime import datetime, timedelta
from ultralytics import YOLO
from sqlalchemy.orm import Session
from sqlalchemy import func
import uuid

from backend.app.models.violation import Violation
from backend.app.models.fine import Fine, FineConfig
from backend.app.models.video import UploadedVideo
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.services.plate_reader import extract_license_plate

logger = logging.getLogger(__name__)

# Load the pretrained YOLO model
model = YOLO('yolov8n.pt')

# Try to load helmet detection model
_helmet_model = None
try:
    if os.path.exists("helmet_model.pt"):
        _helmet_model = YOLO("helmet_model.pt")
        logger.info("Helmet detection model loaded.")
    else:
        logger.warning("helmet_model.pt not found — helmet detection disabled.")
except Exception as e:
    logger.warning(f"Failed to load helmet model: {e}")

# COCO classes we care about
VEHICLE_CLASSES = [2, 3, 5, 7]  # car, motorcycle, bus, truck
COCO_CLASS_TO_VEHICLE = {2: "Car", 3: "Bike", 5: "Bus", 7: "Truck"}

SCREENSHOT_DIR = "screenshots"
os.makedirs(SCREENSHOT_DIR, exist_ok=True)


def _get_fine_amount(db: Session, violation_type: str) -> float:
    config = db.query(FineConfig).filter(FineConfig.violation_type == violation_type).first()
    if config is None:
        logger.warning(f"No FineConfig for {violation_type}, using default 500.0")
        return 500.0
    return config.fine_amount


def _lookup_registry(db: Session, plate: str):
    if not plate:
        return None
    return db.query(VehicleRegistry).filter(
        func.upper(VehicleRegistry.license_plate) == plate.upper()
    ).first()


class TrafficDetector:
    def __init__(self, db: Session, video_id: int):
        self.db = db
        self.video_id = video_id
        self.video = db.query(UploadedVideo).filter(UploadedVideo.id == video_id).first()

    def _detect_helmet(self, crop):
        """Run second-stage helmet classifier on a rider crop. Returns confidence if NO_HELMET, else None."""
        if _helmet_model is None:
            return None
        try:
            results = _helmet_model.predict(source=crop, conf=0.3, verbose=False)
            for box in results[0].boxes:
                cls_name = results[0].names[int(box.cls[0])]
                conf = float(box.conf[0])
                if cls_name == "NO_HELMET" and conf > 0.5:
                    return conf
        except Exception as e:
            logger.warning(f"Helmet detection error: {e}")
        return None

    def p_process_frame(self, frame, frame_idx):
        results = model.predict(source=frame, conf=0.4, verbose=False)
        annotated_frame = results[0].plot()

        boxes = results[0].boxes

        for box in boxes:
            cls = int(box.cls[0])
            conf = float(box.conf[0])

            if cls not in VEHICLE_CLASSES:
                continue

            vehicle_type = COCO_CLASS_TO_VEHICLE.get(cls, "Unknown")
            x1, y1, x2, y2 = map(int, box.xyxy[0])
            crop = frame[y1:y2, x1:x2]

            # Extract license plate via OCR
            try:
                plate = extract_license_plate(crop)
            except Exception as e:
                logger.warning(f"PlateReader error: {e}")
                plate = ""

            # Simulated violation logic (demo)
            if cls == 3 and conf > 0.6:
                if frame_idx % 150 == 0:
                    self._save_violation(annotated_frame, vehicle_type, "SIGNAL_JUMP", conf, plate)
                    break
                elif frame_idx % 50 == 0:
                    # Helmet detection for bikes
                    h = frame.shape[0]
                    rider_crop = frame[y1:min(y2, y1 + int((y2 - y1) * 0.6)), x1:x2]
                    helmet_conf = self._detect_helmet(rider_crop)
                    if helmet_conf is not None:
                        self._save_violation(annotated_frame, vehicle_type, "NO_HELMET", helmet_conf, plate)
                    else:
                        self._save_violation(annotated_frame, vehicle_type, "NO_HELMET", conf, plate)
                    break

            elif cls == 2 and conf > 0.8:
                if frame_idx % 200 == 0:
                    self._save_violation(annotated_frame, vehicle_type, "SIGNAL_JUMP", conf, plate)
                    break
                elif frame_idx % 100 == 0:
                    self._save_violation(annotated_frame, vehicle_type, "SPEEDING", conf, plate)
                    break

            elif cls == 7 and conf > 0.8 and frame_idx % 150 == 0:
                self._save_violation(annotated_frame, vehicle_type, "OVERLOAD", conf, plate)
                break

        return annotated_frame

    def _save_violation(self, frame, vehicle_type, violation_type, confidence, license_plate=""):
        # 1. Save screenshot
        filename = f"violation_{uuid.uuid4().hex}.jpg"
        filepath = os.path.join(SCREENSHOT_DIR, filename)
        cv2.imwrite(filepath, frame)

        # 2. VehicleRegistry lookup
        registry_entry = _lookup_registry(self.db, license_plate)
        if registry_entry:
            resolved_vehicle_type = registry_entry.vehicle_type
            status = "resolved"
        else:
            resolved_vehicle_type = vehicle_type
            status = "unresolved"

        # 3. Create Violation record
        violation = Violation(
            vehicle_type=resolved_vehicle_type,
            video_id=self.video_id,
            type=violation_type,
            confidence_score=confidence,
            screenshot_path=filepath,
            license_plate=license_plate if license_plate else None,
            status=status,
        )
        self.db.add(violation)
        self.db.commit()
        self.db.refresh(violation)

        # 4. Create Fine with FineConfig lookup and due_date
        fine_amount = _get_fine_amount(self.db, violation_type)
        due_date = datetime.utcnow() + timedelta(days=30)
        fine = Fine(
            violation_id=violation.id,
            amount=fine_amount,
            due_date=due_date,
        )
        self.db.add(fine)
        self.db.commit()

        # 5. Broadcast violation event via WebSocket (thread-safe)
        self._broadcast_violation(violation)

    def _broadcast_violation(self, violation: Violation):
        try:
            from backend.app.api.websockets import manager
            from backend.app.main import _main_loop
            if _main_loop is None:
                return
            message = json.dumps({
                "type": "violation",
                "violation_id": violation.id,
                "violation_type": violation.type,
                "vehicle_type": violation.vehicle_type,
                "license_plate": violation.license_plate or "",
                "confidence_score": violation.confidence_score,
                "timestamp": violation.timestamp.isoformat() if violation.timestamp else datetime.utcnow().isoformat(),
            })
            future = asyncio.run_coroutine_threadsafe(
                manager.broadcast(message, self.video_id), _main_loop
            )
            future.result(timeout=5)
        except Exception as e:
            logger.warning(f"Failed to broadcast violation WS event: {e}")
