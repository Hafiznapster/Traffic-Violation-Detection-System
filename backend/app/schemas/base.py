from pydantic import BaseModel, EmailStr
from typing import Optional, List, Generic, TypeVar
from datetime import datetime
import math

# --- Token Schemas ---
class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    email: Optional[str] = None

# --- User Schemas ---
class UserBase(BaseModel):
    name: str
    email: EmailStr

class UserCreate(UserBase):
    password: str
    vehicle_type: Optional[str] = None
    license_plate: Optional[str] = None

class UserResponse(UserBase):
    id: int
    role: str
    vehicle_type: Optional[str] = None
    license_plate: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True

# --- Video Schemas ---
class VideoBase(BaseModel):
    filename: str

class VideoUploadResponse(VideoBase):
    id: int
    upload_date: datetime
    status: str
    # filepath intentionally excluded to avoid leaking server paths

    class Config:
        from_attributes = True

# --- Pagination ---
T = TypeVar("T")

class PaginatedResponse(BaseModel, Generic[T]):
    items: List[T]
    total: int
    page: int
    page_size: int
    total_pages: int

    @classmethod
    def create(cls, items: List[T], total: int, page: int, page_size: int):
        total_pages = math.ceil(total / page_size) if page_size > 0 else 0
        return cls(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )
