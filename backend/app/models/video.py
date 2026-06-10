from sqlalchemy import Column, Integer, String, DateTime, Float
from sqlalchemy.sql import func
from backend.app.db.base_class import Base

class UploadedVideo(Base):
    __tablename__ = "uploaded_videos"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, index=True)
    filepath = Column(String)
    upload_date = Column(DateTime(timezone=True), server_default=func.now())
    status = Column(String, default="uploaded") # e.g., uploaded, processing, completed, failed
    duration = Column(Float, nullable=True) # in seconds
