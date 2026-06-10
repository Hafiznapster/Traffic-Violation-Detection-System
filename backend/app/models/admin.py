from sqlalchemy import Column, Integer, String, Boolean
from backend.app.db.base_class import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, default="citizen")  # "citizen" | "police"
    vehicle_type = Column(String, nullable=True)  # "Car" | "Bike" | "Truck"
    is_active = Column(Boolean, default=True)
    license_plate = Column(String, nullable=True, index=True)
