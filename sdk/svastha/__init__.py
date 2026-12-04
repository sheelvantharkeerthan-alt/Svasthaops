"""
SvasthaOps Python SDK — Official Tracking & External Ingestion Client
"""
import functools
from typing import Dict, Any, List, Optional, Union, Callable

from svastha.client import SvasthaClient
from svastha.run import SvasthaRun
from svastha.autolog import sklearn, pytorch

__version__ = "0.1.0"

_active_run: Optional[SvasthaRun] = None


def init(
    project_id: str,
    run_name: str = "SDK-Run",
    description: str = "",
    hyperparameters: Optional[Dict[str, Any]] = None,
    tags: Optional[List[str]] = None,
    entry_point: Optional[str] = None,
    api_url: Optional[str] = None,
    token: Optional[str] = None,
    api_key: Optional[str] = None,
    auto_buffer: bool = True,
) -> SvasthaRun:
    """
    Initialize and register an active experiment tracking run.
    
    Example:
        import svastha
        
        with svastha.init(project_id="my_project", run_name="ResNet50-Exp1") as run:
            run.log({"loss": 0.45, "acc": 0.88}, step=1)
    """
    global _active_run

    client = SvasthaClient(base_url=api_url, token=token, api_key=api_key)
    run = SvasthaRun(
        project_id=project_id,
        name=run_name,
        description=description,
        hyperparameters=hyperparameters,
        tags=tags,
        entry_point=entry_point,
        client=client,
        auto_buffer=auto_buffer,
    )
    _active_run = run
    return run


def get_active_run() -> Optional[SvasthaRun]:
    """Get currently active SvasthaRun instance, if any."""
    global _active_run
    return _active_run


def log(
    metrics: Dict[str, Union[float, int]],
    step: Optional[int] = None,
    epoch: Optional[int] = None,
):
    """Log metrics to the currently active run."""
    global _active_run
    if not _active_run:
        raise RuntimeError("No active Svastha run. Call `svastha.init(project_id=...)` first.")
    _active_run.log(metrics, step=step, epoch=epoch)


def log_param(key: str, value: Any):
    """Log a parameter to the active run."""
    global _active_run
    if not _active_run:
        raise RuntimeError("No active Svastha run. Call `svastha.init(project_id=...)` first.")
    _active_run.log_param(key, value)


def log_params(params: Dict[str, Any]):
    """Log multiple parameters to the active run."""
    global _active_run
    if not _active_run:
        raise RuntimeError("No active Svastha run. Call `svastha.init(project_id=...)` first.")
    _active_run.log_params(params)


def log_artifact(
    local_path: str,
    artifact_type: str = "model",
    name: Optional[str] = None,
    description: str = "",
) -> Dict[str, Any]:
    """Log an output artifact to the active run."""
    global _active_run
    if not _active_run:
        raise RuntimeError("No active Svastha run. Call `svastha.init(project_id=...)` first.")
    return _active_run.log_artifact(local_path, artifact_type=artifact_type, name=name, description=description)


def set_alert_rule(
    metric_name: str,
    condition: str = ">",
    threshold: float = 0.0,
    severity: str = "warning",
) -> Dict[str, Any]:
    """Set an alert rule on the active run."""
    global _active_run
    if not _active_run:
        raise RuntimeError("No active Svastha run. Call `svastha.init(project_id=...)` first.")
    return _active_run.set_alert_rule(metric_name, condition, threshold, severity)


def finish(status: str = "completed", exit_code: int = 0, error: Optional[str] = None):
    """Finalize the currently active run."""
    global _active_run
    if _active_run:
        _active_run.finish(status=status, exit_code=exit_code, error=error)
        _active_run = None


def track_run(
    project_id: str,
    run_name: Optional[str] = None,
    hyperparameters: Optional[Dict[str, Any]] = None,
    tags: Optional[List[str]] = None,
):
    """
    Decorator for tracking a training function automatically.
    
    Example:
        @svastha.track_run(project_id="my_project", run_name="Train-Fn")
        def train():
            # training logic
            svastha.log({"val_loss": 0.12})
    """
    def decorator(fn: Callable):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            name = run_name or fn.__name__
            with init(project_id=project_id, run_name=name, hyperparameters=hyperparameters, tags=tags) as run:
                return fn(*args, **kwargs)
        return wrapper
    return decorator


__all__ = [
    "init",
    "get_active_run",
    "log",
    "log_param",
    "log_params",
    "log_artifact",
    "set_alert_rule",
    "finish",
    "track_run",
    "SvasthaClient",
    "SvasthaRun",
    "sklearn",
    "pytorch",
]
