from sqlalchemy import Column, Integer, String, Float
from backend.app.db.base_class import Base


class VehicleRegistry(Base):
    __tablename__ = "vehicle_registry"

    id = Column(Integer, primary_key=True, index=True)
    license_plate = Column(String, unique=True, index=True)
    owner_name = Column(String)
    phone = Column(String)
    address = Column(String)
    vehicle_type = Column(String)  # "Car" | "Bike" | "Truck"
    risk_score = Column(Float, default=0.0, nullable=True)  # 0–100 computed risk
