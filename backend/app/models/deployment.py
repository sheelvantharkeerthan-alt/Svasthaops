from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from enum import Enum


class DeploymentStatus(str, Enum):
    PENDING    = "pending"
    PACKAGING  = "packaging"
    BUILDING   = "building"
    DEPLOYING  = "deploying"
    RUNNING    = "running"
    UNHEALTHY  = "unhealthy"
    STOPPING   = "stopping"
    STOPPED    = "stopped"
    FAILED     = "failed"


class DeploymentCreate(BaseModel):
    name:           str = Field(..., min_length=1, max_length=200)
    description:    Optional[str] = Field(default="")
    model_id:       str
    version_id:     str
    project_id:     str
    port:           int = Field(default=8080, ge=1024, le=65535)
    replicas:       int = Field(default=1, ge=1, le=10)
    env_vars:       Optional[Dict[str, str]] = Field(default_factory=dict)
    tags:           Optional[List[str]] = Field(default_factory=list)
    memory_mb:      int = Field(default=512, ge=128, le=16384)
    cpu_limit:      float = Field(default=1.0, ge=0.1, le=8.0)
    auto_scale:     bool = False
    health_path:    str = "/health"
    timeout_s:      int = Field(default=30, ge=5, le=300)


class DeploymentResponse(BaseModel):
    id:               str
    name:             str
    description:      str = ""
    model_id:         str
    model_name:       Optional[str] = None
    version_id:       str
    version_tag:      Optional[str] = None
    project_id:       str
    status:           str
    endpoint_url:     Optional[str] = None
    predict_url:      Optional[str] = None
    health_url:       Optional[str] = None
    port:             int = 8080
    replicas:         int = 1
    memory_mb:        int = 512
    cpu_limit:        float = 1.0
    framework:        Optional[str] = None
    algorithm:        Optional[str] = None
    env_vars:         Dict[str, str] = {}
    tags:             List[str] = []
    logs:             List[str] = []
    metrics:          Dict[str, Any] = {}
    health_status:    Optional[str] = None
    last_health_check: Optional[datetime] = None
    request_count:    int = 0
    error_rate:       float = 0.0
    avg_latency_ms:   float = 0.0
    created_at:       Optional[datetime] = None
    deployed_at:      Optional[datetime] = None
    stopped_at:       Optional[datetime] = None
    task_id:          Optional[str] = None
    dockerfile_path:  Optional[str] = None
    service_path:     Optional[str] = None
