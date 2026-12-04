from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum


class TrainingStatus(str, Enum):
    """Training job lifecycle states."""
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class DatasetConfig(BaseModel):
    """Dataset configuration for training."""
    name: str = Field(..., description="Dataset name (e.g. 'iris', 'digits', 'boston', 'wine', 'breast_cancer') or 'custom'")
    test_size: float = Field(default=0.2, ge=0.05, le=0.5)
    random_state: int = Field(default=42)
    file_path: Optional[str] = None  # For custom uploaded datasets


class TrainingJobCreate(BaseModel):
    """Schema for submitting a training job."""
    experiment_id: str
    project_id: str
    framework: str = Field(..., description="sklearn, pytorch, or tensorflow")
    algorithm: str = Field(..., description="Algorithm name (e.g. random_forest, logistic_regression, neural_net)")
    hyperparameters: Dict[str, Any] = Field(default_factory=dict)
    dataset: DatasetConfig
    description: Optional[str] = ""


class TrainingJobResponse(BaseModel):
    """Schema for training job in API responses."""
    id: str
    experiment_id: str
    project_id: str
    task_id: Optional[str] = None  # Celery task ID
    framework: str
    algorithm: str
    hyperparameters: Dict[str, Any] = {}
    dataset: Dict[str, Any] = {}
    status: str = "queued"
    description: str = ""
    progress: float = 0.0
    current_epoch: Optional[int] = None
    total_epochs: Optional[int] = None
    logs: List[str] = []
    metrics: Dict[str, Any] = {}
    error_message: Optional[str] = None
    model_path: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    duration: Optional[float] = None


class TrainingLogEntry(BaseModel):
    """A single log line from training."""
    timestamp: datetime
    level: str = "info"
    message: str
    step: Optional[int] = None
    metrics: Optional[Dict[str, float]] = None


class ExperimentComparison(BaseModel):
    """Schema for comparing multiple experiments."""
    experiment_ids: List[str] = Field(..., min_length=2, max_length=10)
