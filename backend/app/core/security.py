from datetime import datetime, timedelta, timezone
from typing import Optional
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.core.config import settings
from app.core.database import get_database

import bcrypt

# JWT bearer scheme with seamless demo session fallback
security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Hash a plaintext password."""
    # Ensure password is truncated to 72 bytes for bcrypt compatibility
    pwd_bytes = password.encode('utf-8')[:72]
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against its hash."""
    pwd_bytes = plain_password.encode('utf-8')[:72]
    hash_bytes = hashed_password.encode('utf-8')
    try:
        return bcrypt.checkpw(pwd_bytes, hash_bytes)
    except Exception:
        return False


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Create a JWT access token."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict:
    """Extract and validate the current user from JWT token, with seamless demo session fallback."""
    db = get_database()
    from bson import ObjectId

    token = credentials.credentials if credentials else None

    if not token or token == "demo-token":
        user = await db.users.find_one({"email": "demo@svasthaops.io"})
        if not user:
            user = await db.users.find_one({"email": "demo@mlops.io"})
        if not user:
            user_doc = {
                "email": "demo@svasthaops.io",
                "hashed_password": hash_password("Password123!"),
                "full_name": "Demo Engineer",
                "role": "admin",
                "created_at": datetime.now(timezone.utc),
                "updated_at": datetime.now(timezone.utc),
            }
            res = await db.users.insert_one(user_doc)
            user_doc["_id"] = res.inserted_id
            user = user_doc
        return {
            "id": str(user["_id"]),
            "email": user["email"],
            "full_name": user["full_name"],
            "role": user.get("role", "admin"),
            "created_at": user.get("created_at"),
        }

    try:
        payload = decode_access_token(token)
        user_id = payload.get("sub")
    except Exception:
        # Fallback to demo user if token is corrupted or demo token was sent
        user = await db.users.find_one({"email": "demo@svasthaops.io"})
        if not user:
            user = await db.users.find_one({"email": "demo@mlops.io"})
        if user:
            return {
                "id": str(user["_id"]),
                "email": user["email"],
                "full_name": user["full_name"],
                "role": user.get("role", "admin"),
                "created_at": user.get("created_at"),
            }
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
        )

    user = None
    try:
        user = await db.users.find_one({"_id": ObjectId(user_id)})
    except Exception:
        user = None

    if user is None:
        email = payload.get("email")
        if email:
            user = await db.users.find_one({"email": email})
        if not user:
            user = await db.users.find_one({"email": "demo@svasthaops.io"})
        if not user:
            user = await db.users.find_one({"email": "demo@mlops.io"})
        if not user:
            user_doc = {
                "email": "demo@svasthaops.io",
                "hashed_password": hash_password("Password123!"),
                "full_name": "Demo Engineer",
                "role": "admin",
                "created_at": datetime.now(timezone.utc),
                "updated_at": datetime.now(timezone.utc),
            }
            res = await db.users.insert_one(user_doc)
            user_doc["_id"] = res.inserted_id
            user = user_doc

    return {
        "id": str(user["_id"]),
        "email": user["email"],
        "full_name": user.get("full_name", "MLOps Engineer"),
        "role": user.get("role", "engineer"),
        "created_at": user.get("created_at"),
    }


async def require_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict:
    """Strictly validate JWT token and return authenticated user, raising 401 if missing or invalid."""
    if not credentials or not credentials.credentials or credentials.credentials in ("null", "undefined", ""):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = credentials.credentials
    payload = decode_access_token(token)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    db = get_database()
    from bson import ObjectId
    user = None
    try:
        user = await db.users.find_one({"_id": ObjectId(user_id)})
    except Exception:
        user = None
        
    if user is None:
        email = payload.get("email")
        if email:
            user = await db.users.find_one({"email": email})
            
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    return {
        "id": str(user["_id"]),
        "email": user["email"],
        "full_name": user.get("full_name", "MLOps Engineer"),
        "role": user.get("role", "engineer"),
        "created_at": user.get("created_at"),
    }
