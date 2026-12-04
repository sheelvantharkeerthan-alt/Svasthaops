from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime


class UserCreate(BaseModel):
    """Schema for user registration."""
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=1, max_length=100)


class UserLogin(BaseModel):
    """Schema for user login."""
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    """Schema for user in API responses."""
    id: str
    email: str
    full_name: str
    role: str = "viewer"
    created_at: Optional[datetime] = None


class LoginResponse(BaseModel):
    """Schema for login response with token."""
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class RegisterResponse(BaseModel):
    """Schema for registration response."""
    id: str
    email: str
    full_name: str
    role: str
    created_at: Optional[datetime] = None
    access_token: str
    token_type: str = "bearer"
