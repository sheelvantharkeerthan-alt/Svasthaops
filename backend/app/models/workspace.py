from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum


class WorkspaceStatusEnum(str, Enum):
    PROVISIONING = "provisioning"
    RUNNING = "running"
    IDLE = "idle"
    HIBERNATED = "hibernated"
    ERROR = "error"


class ComputeTierEnum(str, Enum):
    CPU_SMALL = "cpu_small"      # 2 vCPU, 4GB RAM
    CPU_MEDIUM = "cpu_medium"    # 4 vCPU, 16GB RAM
    GPU_T4 = "gpu_t4"            # 4 vCPU, 16GB RAM, 1x NVIDIA T4 (16GB)
    GPU_A100 = "gpu_a100"        # 8 vCPU, 32GB RAM, 1x NVIDIA A100 (40GB)


class WorkspaceOpenRequest(BaseModel):
    compute_tier: Optional[ComputeTierEnum] = ComputeTierEnum.CPU_SMALL
    force_restart: Optional[bool] = False


class WorkspaceResponse(BaseModel):
    id: str
    project_id: str
    project_name: str
    status: WorkspaceStatusEnum = WorkspaceStatusEnum.RUNNING
    compute_tier: ComputeTierEnum = ComputeTierEnum.CPU_SMALL
    framework: str = "PyTorch"
    python_version: str = "3.11"
    container_id: str
    volume_path: str
    cold_start_ms: int = 150
    uptime_seconds: int = 0
    idle_seconds: int = 0
    last_active_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    files_count: int = 0
    storage_bytes: int = 0
    message: Optional[str] = None
