from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from backend.app.db.base_class import Base


class Fine(Base):
    __tablename__ = "fines"

    id = Column(Integer, primary_key=True, index=True)
    violation_id = Column(Integer, ForeignKey("violations.id"), unique=True)
    amount = Column(Float)
    payment_status = Column(String, default="unpaid")  # "unpaid" | "paid" | "waived"
    receipt_number = Column(String, nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=True)  # violation.timestamp + 30 days
    dispute_status = Column(String, nullable=True)  # null | "pending" | "accepted" | "rejected"
    dispute_reason = Column(String, nullable=True)
    ai_recommendation = Column(String, nullable=True)  # "accept" | "reject" | "review"
    ai_reasoning = Column(String, nullable=True)

    violation = relationship("Violation", back_populates="fine")


class FineConfig(Base):
    __tablename__ = "fine_config"

    id = Column(Integer, primary_key=True, index=True)
    violation_type = Column(String, unique=True, index=True)
    fine_amount = Column(Float)
