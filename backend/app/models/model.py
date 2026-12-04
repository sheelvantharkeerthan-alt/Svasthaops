from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum


class ModelFramework(str, Enum):
    SKLEARN    = "sklearn"
    PYTORCH    = "pytorch"
    TENSORFLOW = "tensorflow"
    XGBOOST    = "xgboost"
    LIGHTGBM   = "lightgbm"
    CATBOOST   = "catboost"
    ONNX       = "onnx"
    CUSTOM     = "custom"


class ModelStage(str, Enum):
    NONE       = "none"
    STAGING    = "staging"
    PRODUCTION = "production"
    ARCHIVED   = "archived"


class ModelCreate(BaseModel):
    name:        str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(default="", max_length=1000)
    project_id:  str
    framework:   ModelFramework = ModelFramework.CUSTOM
    tags:        Optional[List[str]] = Field(default_factory=list)


class ModelResponse(BaseModel):
    id:                 str
    name:               str
    description:        str = ""
    framework:          str
    project_id:         Optional[str] = None
    orphaned:           bool = False
    source_project_name: Optional[str] = None
    created_at:         Optional[datetime] = None
    latest_version:     Optional[str] = None
    version_count:      int = 0
    versions:           Optional[List[dict]] = None
    production_version: Optional[str] = None
    staging_version:    Optional[str] = None
    tags:               List[str] = Field(default_factory=list)


class ModelVersionCreate(BaseModel):
    version:       str = Field(..., min_length=1, max_length=50)
    description:   Optional[str] = Field(default="", max_length=1000)
    experiment_id: Optional[str] = None
    metrics:       Optional[Dict[str, Any]] = Field(default_factory=dict)
    file_path:     Optional[str] = None
    tags:          Optional[List[str]] = Field(default_factory=list)
    run_id:        Optional[str] = None


class ModelVersionResponse(BaseModel):
    id:            str
    model_id:      str
    version:       str
    description:   str = ""
    stage:         str = "none"
    metrics:       Dict[str, Any] = {}
    experiment_id: Optional[str] = None
    file_path:     Optional[str] = None
    file_size:     Optional[int] = None
    created_at:    Optional[datetime] = None
    tags:          List[str] = Field(default_factory=list)
    run_id:        Optional[str] = None


class StageUpdate(BaseModel):
    stage: ModelStage
    reason: Optional[str] = None
