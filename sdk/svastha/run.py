"""
SvasthaOps Python SDK — SvasthaRun Active Run Tracking Instance
"""
import os
import sys
import traceback
import platform
import hashlib
from typing import Dict, Any, List, Optional, Union
from svastha.client import SvasthaClient
from svastha.buffer import MetricBuffer


class SvasthaRun:
    """
    Active experiment run object. Manages metrics logging, artifact capturing,
    watchdog alerts, and automatic lifecycle completion via context managers.
    """

    def __init__(
        self,
        project_id: str,
        name: str = "SDK-Run",
        description: str = "",
        hyperparameters: Optional[Dict[str, Any]] = None,
        tags: Optional[List[str]] = None,
        entry_point: Optional[str] = None,
        client: Optional[SvasthaClient] = None,
        auto_buffer: bool = True,
    ):
        self.project_id = project_id
        self.name = name
        self.description = description
        self.hyperparameters = hyperparameters or {}
        self.tags = tags or ["python_sdk"]
        self.entry_point = entry_point or (sys.argv[0] if sys.argv else "script.py")
        self.client = client or SvasthaClient()
        self.status = "running"
        self._step_counter = 0

        # Snapshot environment
        env_snapshot = {
            "python_version": platform.python_version(),
            "platform": platform.platform(),
            "compute_tier": os.environ.get("SVASTHA_COMPUTE_TIER", "local_machine"),
        }

        # Auto-login if token is missing
        if not self.client.token:
            try:
                self.client.login()
            except Exception:
                pass

        # Create live run in platform
        run_record = self.client.create_run(
            project_id=self.project_id,
            name=self.name,
            description=self.description,
            hyperparameters=self.hyperparameters,
            tags=self.tags,
            entry_point=self.entry_point,
            environment_snapshot=env_snapshot,
        )
        self.run_id = run_record.get("run_id") or run_record.get("id") or "run_unknown"

        # Initialize background metric buffer
        self.auto_buffer = auto_buffer
        if self.auto_buffer:
            self._buffer = MetricBuffer(flush_callback=self._flush_batch)
        else:
            self._buffer = None

    def _flush_batch(self, points: List[Dict[str, Any]]):
        """Send a batch of points to the backend."""
        self.client.log_metrics(self.project_id, self.run_id, points)

    def log(
        self,
        metrics: Dict[str, Union[float, int]],
        step: Optional[int] = None,
        epoch: Optional[int] = None,
    ):
        """
        Log one or multiple numerical metrics for the run.
        
        Example:
            run.log({"loss": 0.24, "accuracy": 0.94}, step=10)
        """
        if step is None:
            step = self._step_counter
            self._step_counter += 1
        else:
            self._step_counter = max(self._step_counter, step + 1)

        points = []
        for m_name, val in metrics.items():
            points.append({
                "run_id": self.run_id,
                "metric_name": m_name,
                "value": float(val) if val is not None else 0.0,
                "step": step,
                "epoch": epoch,
            })

        if self._buffer:
            self._buffer.add_points(points)
        else:
            self.client.log_metrics(self.project_id, self.run_id, points)

    def log_param(self, key: str, value: Any):
        """Log a single hyperparameter."""
        self.hyperparameters[key] = value

    def log_params(self, params: Dict[str, Any]):
        """Log a dictionary of hyperparameters."""
        self.hyperparameters.update(params)

    def log_artifact(
        self,
        local_path: str,
        artifact_type: str = "model",
        name: Optional[str] = None,
        description: str = "",
    ) -> Dict[str, Any]:
        """
        Log an output model file, checkpoint, evaluation plot, or dataset.
        """
        if not os.path.exists(local_path):
            print(f"[svastha.run] Warning: Artifact path '{local_path}' does not exist on disk.")
            return {}

        file_name = name or os.path.basename(local_path)
        size_bytes = os.path.getsize(local_path)

        # Compute SHA256 checksum
        hasher = hashlib.sha256()
        with open(local_path, "rb") as f:
            while chunk := f.read(65536):
                hasher.update(chunk)
        checksum = hasher.hexdigest()

        artifact_meta = {
            "name": file_name,
            "type": artifact_type,
            "path": local_path,
            "size_bytes": size_bytes,
            "checksum": checksum,
            "description": description,
        }

        # Attempt API attachment or log locally
        try:
            url = f"/experiments/{self.project_id}/runs/{self.run_id}/artifacts"
            return self.client._request("POST", url, artifact_meta)
        except Exception:
            # Fallback if specific artifact endpoint not mounted
            return artifact_meta

    def set_alert_rule(
        self,
        metric_name: str,
        condition: str = ">",
        threshold: float = 0.0,
        severity: str = "warning",
    ) -> Dict[str, Any]:
        """Configure a real-time watchdog alert rule for this run."""
        return self.client.add_alert_rule(
            project_id=self.project_id,
            run_id=self.run_id,
            metric_name=metric_name,
            condition=condition,
            threshold=threshold,
            severity=severity,
        )

    def finish(
        self,
        status: str = "completed",
        exit_code: int = 0,
        error: Optional[str] = None,
        output_log: str = "",
    ):
        """Finalize the run record, flush all pending metrics, and close background workers."""
        if self.status in ("completed", "failed"):
            return

        if self._buffer:
            self._buffer.shutdown()

        self.status = status
        try:
            self.client.finalize_run(
                project_id=self.project_id,
                run_id=self.run_id,
                status=status,
                exit_code=exit_code,
                output_log=output_log,
                error=error,
            )
        except Exception as e:
            print(f"[svastha.run] Warning: Failed to finalize run via API: {e}")

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type is None:
            self.finish(status="completed", exit_code=0)
        else:
            err_trace = "".join(traceback.format_exception(exc_type, exc_val, exc_tb))
            self.finish(
                status="failed",
                exit_code=1,
                error=str(exc_val),
                output_log=f"Execution failed with uncaught exception:\n{err_trace}"
            )
            # Do not suppress exception so user's script behaves normally
            return False
