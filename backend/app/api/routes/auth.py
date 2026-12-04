from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime, timezone
from bson import ObjectId
from app.core.database import get_database
from app.core.security import (
    hash_password, verify_password, create_access_token, get_current_user, require_current_user,
)
from app.models.user import UserCreate, UserLogin, UserResponse, LoginResponse, RegisterResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(user_data: UserCreate):
    """Register a new user account."""
    db = get_database()

    # Check if email already exists
    existing = await db.users.find_one({"email": user_data.email})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    # Create user document
    user_doc = {
        "email": user_data.email,
        "password_hash": hash_password(user_data.password),
        "full_name": user_data.full_name,
        "role": "engineer",
        "created_at": datetime.now(timezone.utc),
    }

    result = await db.users.insert_one(user_doc)
    user_id = str(result.inserted_id)

    # Create access token
    access_token = create_access_token(data={"sub": user_id})

    return RegisterResponse(
        id=user_id,
        email=user_data.email,
        full_name=user_data.full_name,
        role="engineer",
        created_at=user_doc["created_at"],
        access_token=access_token,
        token_type="bearer",
    )


@router.post("/login", response_model=LoginResponse)
async def login(user_data: UserLogin):
    """Login with email and password."""
    db = get_database()

    user = await db.users.find_one({"email": user_data.email})
    if not user or not verify_password(user_data.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    user_id = str(user["_id"])
    access_token = create_access_token(data={"sub": user_id})

    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse(
            id=user_id,
            email=user["email"],
            full_name=user["full_name"],
            role=user.get("role", "viewer"),
            created_at=user.get("created_at"),
        ),
    )


@router.get("/me", response_model=UserResponse)
async def get_current_user_profile(current_user: dict = Depends(require_current_user)):
    """Get the current authenticated user profile."""
    return UserResponse(
        id=current_user["id"],
        email=current_user["email"],
        full_name=current_user["full_name"],
        role=current_user["role"],
        created_at=current_user.get("created_at"),
    )
