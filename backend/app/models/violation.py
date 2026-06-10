from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from backend.app.db.base_class import Base


class Violation(Base):
    __tablename__ = "violations"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_type = Column(String, index=True)  # e.g., Car, Bike, Truck
    video_id = Column(Integer, ForeignKey("uploaded_videos.id"), nullable=True)
    timestamp = Column(DateTime(timezone=True), server_default=func.now())
    type = Column(String, index=True)  # e.g., NO_HELMET, SIGNAL_JUMP
    confidence_score = Column(Float)
    screenshot_path = Column(String, nullable=True)
    license_plate = Column(String, nullable=True, index=True)  # OCR result
    status = Column(String, default="unresolved", index=True)  # "resolved" | "unresolved"
    notes = Column(String, nullable=True)  # for manual entries

    video = relationship("UploadedVideo", backref="violations")
    fine = relationship("Fine", back_populates="violation", uselist=False)
