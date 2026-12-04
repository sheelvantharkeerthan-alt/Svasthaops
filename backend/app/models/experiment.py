from pydantic import BaseModel, Field
from typing import Optional, Dict, List, Any
from datetime import datetime
from enum import Enum


class ExperimentStatus(str, Enum):
    """Experiment run status."""
    CREATED = "created"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ArtifactRecord(BaseModel):
    """Metadata for an artifact produced by a run."""
    name: str
    path: str
    size_bytes: int = 0
    size_formatted: str = "0 B"
    type: str = "file"  # model | plot | data | log | file
    created_at: Optional[str] = None


class EnvironmentSnapshot(BaseModel):
    """Environment specification and dependencies captured at run start."""
    compute_tier: str = "cpu_small"
    python_version: str = "3.11"
    packages: List[Dict[str, str]] = Field(default_factory=list)  # [{"name": "torch", "version": "2.2.0"}]
    cuda_driver: Optional[str] = None


class MetricPointRecord(BaseModel):
    """Single point in a time-series metric curve."""
    run_id: str
    metric_name: str
    value: float
    step: Optional[int] = 0
    epoch: Optional[int] = None
    timestamp: str


class MetricPointBatch(BaseModel):
    """Batch of metric points to log in a single request."""
    points: List[MetricPointRecord]


class ExperimentRunRecord(BaseModel):
    """Comprehensive schema for an experiment run record (Phase 0)."""
    id: str
    run_id: str
    project_id: str
    name: str
    description: str = ""
    status: ExperimentStatus = ExperimentStatus.CREATED
    entry_point: str = "train.py"
    hyperparameters: Dict[str, Any] = Field(default_factory=dict)
    code_version: Optional[str] = None  # Checkpoint ID (Workspace Phase 7) or git commit hash
    environment_snapshot: EnvironmentSnapshot = Field(default_factory=EnvironmentSnapshot)
    metrics_summary: Dict[str, Any] = Field(default_factory=dict)  # Latest/best values per metric
    artifacts: List[ArtifactRecord] = Field(default_factory=list)
    source: str = "workspace_job"  # workspace_job | workspace_script | workspace_notebook | external
    tags: List[str] = Field(default_factory=list)
    created_by: str = "system"
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    duration_seconds: Optional[float] = None
    exit_code: Optional[int] = None
    error: Optional[str] = None
    output_log_tail: Optional[str] = ""
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


# Backwards compatibility schemas
class ExperimentCreate(BaseModel):
    """Schema for creating an experiment."""
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(default="", max_length=1000)
    project_id: str
    entry_point: Optional[str] = "train.py"
    params: Optional[Dict[str, Any]] = Field(default_factory=dict)
    hyperparameters: Optional[Dict[str, Any]] = Field(default_factory=dict)
    code_version: Optional[str] = None
    compute_tier: Optional[str] = "cpu_small"
    tags: Optional[List[str]] = Field(default_factory=list)
    source: Optional[str] = "workspace_job"


class StatusUpdate(BaseModel):
    """Schema for updating experiment status."""
    status: ExperimentStatus
    exit_code: Optional[int] = None
    error: Optional[str] = None


class MetricLog(BaseModel):
    """Schema for logging a single metric."""
    key: str = Field(..., min_length=1)
    value: float
    step: Optional[int] = None
    epoch: Optional[int] = None


class ParamLog(BaseModel):
    """Schema for logging a parameter."""
    key: str = Field(..., min_length=1)
    value: Any


class MetricRecord(BaseModel):
    """Schema for a stored metric record."""
    key: str
    value: float
    step: Optional[int] = None
    epoch: Optional[int] = None
    timestamp: Optional[datetime] = None


class ExperimentResponse(BaseModel):
    """Schema for experiment in API responses."""
    id: str
    run_id: Optional[str] = None
    name: str
    description: str = ""
    project_id: str
    status: str = "created"
    entry_point: Optional[str] = "train.py"
    params: Dict[str, Any] = {}
    hyperparameters: Dict[str, Any] = {}
    code_version: Optional[str] = None
    environment_snapshot: Optional[Dict[str, Any]] = None
    metrics: Dict[str, Any] = {}
    metrics_summary: Dict[str, Any] = {}
    artifacts: List[Dict[str, Any]] = []
    source: Optional[str] = "workspace_job"
    tags: List[str] = []
    created_at: Optional[Any] = None
    updated_at: Optional[Any] = None
    duration: Optional[float] = None
    duration_seconds: Optional[float] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
