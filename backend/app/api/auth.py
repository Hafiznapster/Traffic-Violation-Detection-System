from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import timedelta
from slowapi import Limiter
from slowapi.util import get_remote_address

from backend.app.db.session import get_db
from backend.app.models.admin import User
from backend.app.models.vehicle_registry import VehicleRegistry
from backend.app.schemas.base import Token, UserResponse, UserCreate
from backend.app.core.security import verify_password, create_access_token, get_password_hash, ACCESS_TOKEN_EXPIRE_MINUTES
from backend.app.api.dependencies import get_current_active_user

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)


@router.post("/login", response_model=Token)
@limiter.limit("10/minute")
def login_for_access_token(
    request: Request,
    db: Session = Depends(get_db),
    form_data: OAuth2PasswordRequestForm = Depends()
):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated"
        )
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}


@router.get("/me", response_model=UserResponse)
def read_users_me(current_user: User = Depends(get_current_active_user)):
    return current_user


@router.post("/register", response_model=UserResponse)
@limiter.limit("5/minute")
def register_user(
    request: Request,
    user_in: UserCreate,
    db: Session = Depends(get_db)
):
    existing = db.query(User).filter(User.email == user_in.email).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail="The user with this username already exists in the system.",
        )

    # Verify license plate in VehicleRegistry if provided
    if user_in.license_plate:
        registry_entry = db.query(VehicleRegistry).filter(
            func.upper(VehicleRegistry.license_plate) == user_in.license_plate.upper()
        ).first()
        if not registry_entry:
            raise HTTPException(
                status_code=404,
                detail="License plate not found in vehicle registry"
            )

    hashed_password = get_password_hash(user_in.password)
    db_user = User(
        name=user_in.name,
        email=user_in.email,
        password_hash=hashed_password,
        role="citizen",
        vehicle_type=user_in.vehicle_type,
        license_plate=user_in.license_plate,
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user
