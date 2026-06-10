from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Request
from sqlalchemy.orm import Session
import os
import shutil
from uuid import uuid4
from datetime import datetime

from backend.app.db.session import get_db
from backend.app.models.video import UploadedVideo
from backend.app.schemas.base import VideoUploadResponse
from backend.app.api.dependencies import get_current_active_user, get_current_police_user
from backend.app.models.admin import User
from backend.app.models.violation import Violation
from backend.app.models.fine import Fine
from pydantic import BaseModel
from backend.app.api import processing

router = APIRouter()
router.include_router(processing.router)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024  # 500 MB
MAX_DURATION_SECONDS = 30 * 60  # 30 minutes


@router.post("/upload", response_model=VideoUploadResponse)
async def upload_video(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    if not file.filename.endswith(".mp4"):
        raise HTTPException(status_code=400, detail="Only MP4 files are supported.")

    # Check content-length header before reading
    content_length = request.headers.get("content-length")
    if content_length and int(content_length) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="File size exceeds the 500 MB limit")

    # Generate unique filename
    unique_filename = f"{uuid4()}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)

    # Read file in chunks and check size
    total_size = 0
    with open(file_path, "wb") as buffer:
        while True:
            chunk = await file.read(1024 * 1024)  # 1MB chunks
            if not chunk:
                break
            total_size += len(chunk)
            if total_size > MAX_FILE_SIZE_BYTES:
                buffer.close()
                os.remove(file_path)
                raise HTTPException(status_code=413, detail="File size exceeds the 500 MB limit")
            buffer.write(chunk)

    # Check video duration using cv2
    try:
        import cv2
        cap = cv2.VideoCapture(file_path)
        fps = cap.get(cv2.CAP_PROP_FPS)
        frame_count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        cap.release()
        if fps > 0:
            duration = frame_count / fps
            if duration > MAX_DURATION_SECONDS:
                os.remove(file_path)
                raise HTTPException(status_code=422, detail="Video duration exceeds the 30-minute limit")
        else:
            duration = None
    except HTTPException:
        raise
    except Exception:
        duration = None

    db_video = UploadedVideo(
        filename=file.filename,
        filepath=file_path,
        upload_date=datetime.utcnow(),
        status="uploaded",
        duration=duration,
    )
    db.add(db_video)
    db.commit()
    db.refresh(db_video)

    return db_video


@router.get("/", response_model=list[VideoUploadResponse])
def list_videos(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    videos = db.query(UploadedVideo).offset(skip).limit(limit).all()
    return videos


@router.delete("/{video_id}")
def delete_video(
    video_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    video = db.query(UploadedVideo).filter(UploadedVideo.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")

    try:
        if os.path.exists(video.filepath):
            os.remove(video.filepath)
        db.delete(video)
        db.commit()
        return {"message": "Video successfully deleted"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to delete video: {str(e)}")


class VideoAnalysisResult(BaseModel):
    id: int
    vehicle_type: str
    type: str
    fine_amount: float
    confidence_score: float


@router.get("/{video_id}/results", response_model=list[VideoAnalysisResult])
def get_video_results(
    video_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_police_user)
):
    results = (
        db.query(Violation, Fine)
        .join(Fine, Fine.violation_id == Violation.id)
        .filter(Violation.video_id == video_id)
        .all()
    )
    return [
        {
            "id": v.id,
            "vehicle_type": v.vehicle_type,
            "type": v.type,
            "fine_amount": f.amount,
            "confidence_score": v.confidence_score,
        }
        for v, f in results
    ]
