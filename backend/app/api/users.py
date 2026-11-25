import logging
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from ..core.security import create_access_token, decode_access_token, hash_password, verify_password
from ..models.database import get_db
from ..models.models import User as UserModel
from ..models.schemas import Token, User, UserCreate, UserLogin

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/users", tags=["users"])


def get_current_user_id(authorization: Optional[str] = Header(None)) -> int:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail={"code": "missing_token", "message": "Missing Bearer token"},
        )
    subject = decode_access_token(authorization.split(" ", 1)[1].strip())
    if subject is None:
        raise HTTPException(
            status_code=401,
            detail={"code": "invalid_token", "message": "Token is invalid or expired"},
        )
    return int(subject)


@router.post("", response_model=User, status_code=201)
def create_user(user: UserCreate, db: Session = Depends(get_db)):
    email = user.email.strip().lower()
    existing = db.query(UserModel).filter(UserModel.email == email).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail={"code": "email_taken", "message": "That email is already registered"},
        )

    db_user = UserModel(email=email, hashed_password=hash_password(user.password))
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user


@router.post("/login", response_model=Token)
def login(payload: UserLogin, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(UserModel).filter(UserModel.email == email).first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=401,
            detail={"code": "invalid_credentials", "message": "Incorrect email or password"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=403,
            detail={"code": "inactive_user", "message": "This account is disabled"},
        )
    return Token(access_token=create_access_token(str(user.id)))


@router.get("/me", response_model=User)
def read_me(
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "user_not_found", "message": "User not found"},
        )
    return user


@router.get("/{user_id}", response_model=User)
def get_user(user_id: int, db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=404,
            detail={"code": "user_not_found", "message": "User not found"},
        )
    return user
