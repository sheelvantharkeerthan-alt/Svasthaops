from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum


class SourceTypeEnum(str, Enum):
    ZIP_UPLOAD = "ZIP_UPLOAD"
    FILE_UPLOAD = "FILE_UPLOAD"
    GITHUB = "GITHUB"
    GIT_URL = "GIT_URL"
    TEMPLATE = "TEMPLATE"
    NOTEBOOK = "NOTEBOOK"
    DATASET = "DATASET"
    CLOUD = "CLOUD"
    SCRATCH = "SCRATCH"


class ImportStageEnum(str, Enum):
    CONNECTING = "Connecting"
    DOWNLOADING = "Downloading"
    EXTRACTING = "Extracting"
    SCANNING = "Scanning"
    READY_FOR_REVIEW = "Ready for Review"
    COMPLETED = "Completed"
    FAILED = "Failed"


class DetectedConfig(BaseModel):
    framework: str = "PyTorch"
    python_version: str = "3.11"
    entry_point: str = "train.py"
    dependencies_file: str = "requirements.txt"
    dependency_count: int = 0
    dependencies: List[str] = []
    datasets: List[str] = []
    notebooks: List[str] = []
    model_architecture: Optional[str] = None
    file_count: int = 0
    size_mb: float = 0.0


class ImportJobCreate(BaseModel):
    source_type: SourceTypeEnum
    source_reference: str
    branch: Optional[str] = None
    commit_sha: Optional[str] = None


class ImportJobResponse(BaseModel):
    job_id: str
    user_id: str
    source_type: SourceTypeEnum
    source_reference: str
    branch: Optional[str] = None
    commit_sha: Optional[str] = None
    stage: ImportStageEnum = ImportStageEnum.CONNECTING
    progress: int = 0
    detected_config: Optional[DetectedConfig] = None
    error_message: Optional[str] = None
    logs: List[str] = []
    created_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
