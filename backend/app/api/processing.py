from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
import asyncio
import json
import logging

from backend.app.db.session import SessionLocal, get_db
from backend.app.models.video import UploadedVideo
from backend.app.api.dependencies import get_current_police_user
from backend.app.models.admin import User
from backend.app.services.yolo_detector import TrafficDetector
from backend.app.api.websockets import manager
from backend.app.services.frame_extractor import encode_frame_base64, FrameExtractor

logger = logging.getLogger(__name__)

router = APIRouter()


def _broadcast_sync(coro):
    """Thread-safe broadcast from background thread to the main event loop."""
    from backend.app.main import _main_loop
    if _main_loop is None:
        return
    try:
        future = asyncio.run_coroutine_threadsafe(coro, _main_loop)
        future.result(timeout=5)
    except Exception as e:
        logger.warning(f"WebSocket broadcast failed: {e}")


def process_video_task(video_id: int):
    """Background task that creates its own DB session and uses thread-safe WS dispatch."""
    db = SessionLocal()
    video = None
    try:
        video = db.query(UploadedVideo).filter(UploadedVideo.id == video_id).first()
        if not video:
            return

        video.status = "processing"
        db.commit()

        extractor = FrameExtractor(video.filepath)
        detector = TrafficDetector(db, video_id)

        frame_stride = 5
        for i, frame in enumerate(extractor.generate_frames()):
            if i % frame_stride == 0:
                annotated_frame = detector.p_process_frame(frame, i)

                b64_frame = encode_frame_base64(annotated_frame)
                _broadcast_sync(manager.broadcast(json.dumps({
                    "type": "frame",
                    "data": b64_frame
                }), video_id))

        extractor.release()

        # Refresh risk scores for all plates detected in this video
        from backend.app.models.violation import Violation
        from backend.app.services.risk_scorer import update_risk_score
        plates = db.query(Violation.license_plate).filter(
            Violation.video_id == video_id,
            Violation.license_plate.isnot(None)
        ).distinct().all()
        for (plate,) in plates:
            update_risk_score(plate, db)

        video.status = "completed"
        db.commit()

        _broadcast_sync(manager.broadcast(json.dumps({
            "type": "status",
            "data": "completed"
        }), video_id))

    except Exception as e:
        logger.error(f"Video processing failed for video_id={video_id}: {e}")
        db.rollback()
        if video:
            try:
                video.status = f"failed: {str(e)}"
                db.commit()
            except Exception:
                db.rollback()
    finally:
        db.close()


@router.post("/{video_id}/process")
async def process_video(
    video_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    video = db.query(UploadedVideo).filter(UploadedVideo.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")

    if video.status == "processing":
        return {"message": "Video is already processing"}

    # Allow re-processing completed or failed videos
    video.status = "uploaded"
    db.commit()

    background_tasks.add_task(process_video_task, video_id)
    return {"message": "Video processing started in background"}
