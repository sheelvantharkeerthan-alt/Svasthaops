from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum


class CreationMethodEnum(str, Enum):
    TEMPLATE = "template"
    UPLOAD_ZIP = "upload_zip"
    UPLOAD_FOLDER = "upload_folder"
    UPLOAD_FILES = "upload_files"
    GITHUB = "github"
    GITLAB = "gitlab"
    DATASET_IMPORT = "dataset_import"
    SCRATCH = "scratch"


class ProjectStatusEnum(str, Enum):
    DRAFT = "draft"
    PROVISIONING = "provisioning"
    READY = "ready"
    FAILED = "failed"


class ProjectDraftCreate(BaseModel):
    """Schema for saving a project draft mid-wizard."""
    id: Optional[str] = None
    name: Optional[str] = Field(default="Untitled Project", max_length=200)
    creation_method: Optional[CreationMethodEnum] = CreationMethodEnum.SCRATCH
    last_step: Optional[str] = "chooser"
    step_data: Optional[Dict[str, Any]] = None


class ProjectCreate(BaseModel):
    """Schema for creating a project."""
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(default="", max_length=1000)
    framework: Optional[str] = Field(default="Scikit-Learn")
    tag: Optional[str] = Field(default="ML Pipeline")
    creation_method: Optional[CreationMethodEnum] = CreationMethodEnum.SCRATCH
    source_type: Optional[str] = Field(default="scratch")
    source_reference: Optional[str] = Field(default=None)
    branch: Optional[str] = Field(default=None)
    commit_sha: Optional[str] = Field(default=None)
    python_version: Optional[str] = Field(default="3.11")
    entry_point: Optional[str] = Field(default="train.py")
    dependencies_file: Optional[str] = Field(default="requirements.txt")
    datasets: Optional[List[str]] = Field(default=[])
    status: Optional[ProjectStatusEnum] = ProjectStatusEnum.PROVISIONING
    last_step: Optional[str] = None
    step_data: Optional[Dict[str, Any]] = None
    detected_config: Optional[Dict[str, Any]] = Field(default=None)
    pipeline_config: Optional[Dict[str, Any]] = Field(default=None)
    dataset_analysis: Optional[Dict[str, Any]] = Field(default=None)


class ProjectUpdate(BaseModel):
    """Schema for updating a project."""
    name: Optional[str] = Field(default=None, max_length=200)
    description: Optional[str] = Field(default=None, max_length=1000)
    framework: Optional[str] = Field(default=None)
    tag: Optional[str] = Field(default=None)
    status: Optional[ProjectStatusEnum] = None
    entry_point: Optional[str] = Field(default=None)
    python_version: Optional[str] = Field(default=None)
    last_step: Optional[str] = None
    step_data: Optional[Dict[str, Any]] = None


class ProjectResponse(BaseModel):
    """Schema for project in API responses."""
    id: str
    name: str
    description: str = ""
    framework: str = "Scikit-Learn"
    tag: str = "ML Pipeline"
    owner_id: str
    owner_name: str = ""
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    experiment_count: int = 0
    model_count: int = 0
    creation_method: str = "scratch"
    source_type: str = "scratch"
    source_reference: Optional[str] = None
    branch: Optional[str] = None
    commit_sha: Optional[str] = None
    python_version: Optional[str] = "3.11"
    entry_point: Optional[str] = "train.py"
    dependencies_file: Optional[str] = "requirements.txt"
    datasets: Optional[List[str]] = []
    status: str = "ready"
    last_step: Optional[str] = None
    step_data: Optional[Dict[str, Any]] = None
    detected_config: Optional[Dict[str, Any]] = None
    zip_analysis: Optional[Dict[str, Any]] = None
    pipeline_config: Optional[Dict[str, Any]] = None
    dataset_analysis: Optional[Dict[str, Any]] = None
