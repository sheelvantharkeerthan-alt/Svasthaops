"""
SvasthaOps Python Client — HTTP Communication Engine
"""
import os
import json
import urllib.request
import urllib.error
from typing import Dict, Any, List, Optional


class SvasthaClient:
    """HTTP Client for communicating with the SvasthaOps REST API."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        token: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout: int = 15,
    ):
        raw_url = base_url or os.environ.get("SVASTHA_API_URL") or "http://127.0.0.1:8000/api/v1"
        self.base_url = raw_url.rstrip("/")
        if not self.base_url.endswith("/api/v1") and not "/api/" in self.base_url:
            self.base_url = f"{self.base_url}/api/v1"
            
        self.token = token or os.environ.get("SVASTHA_TOKEN") or os.environ.get("SVASTHA_API_KEY") or api_key
        self.timeout = timeout

    def login(self, email: str = "demo@mlops.io", password: str = "Password123!") -> str:
        """Authenticate with username/password to obtain JWT access token."""
        url = f"{self.base_url}/auth/login"
        payload = json.dumps({"email": email, "password": password}).encode("utf-8")
        req = urllib.request.Request(url, data=payload, method="POST")
        req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                self.token = data.get("access_token")
                return self.token
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8")
            raise RuntimeError(f"Svastha login failed (HTTP {e.code}): {err_body}")

    def _request(self, method: str, path: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Send authenticated HTTP request with JSON payload."""
        url = f"{self.base_url}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Content-Type", "application/json")
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")

        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                res_data = resp.read().decode("utf-8")
                return json.loads(res_data) if res_data else {}
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8")
            try:
                parsed = json.loads(body)
                err_msg = parsed.get("detail") or parsed.get("message") or body
            except Exception:
                err_msg = body
            raise RuntimeError(f"Svastha API error [{method} {path} - HTTP {e.code}]: {err_msg}")
        except Exception as e:
            raise RuntimeError(f"Svastha connection error [{method} {path}]: {str(e)}")

    def create_run(
        self,
        project_id: str,
        name: str = "SDK-Run",
        description: str = "",
        hyperparameters: Optional[Dict[str, Any]] = None,
        tags: Optional[List[str]] = None,
        entry_point: str = "main.py",
        code_version: Optional[str] = None,
        environment_snapshot: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Create a new experiment run in the project catalog."""
        payload = {
            "project_id": project_id,
            "name": name,
            "description": description,
            "hyperparameters": hyperparameters or {},
            "tags": tags or ["python_sdk"],
            "entry_point": entry_point,
            "code_version": code_version,
            "environment_snapshot": environment_snapshot or {},
        }
        return self._request("POST", f"/experiments/{project_id}/runs", payload)

    def log_metrics(
        self,
        project_id: str,
        run_id: str,
        points: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Batch post time-series metric points."""
        payload = {"points": points}
        return self._request("POST", f"/experiments/{project_id}/runs/{run_id}/metrics", payload)

    def finalize_run(
        self,
        project_id: str,
        run_id: str,
        status: str = "completed",
        exit_code: int = 0,
        output_log: str = "",
        error: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Finalize the run with terminal status and logs."""
        payload = {
            "status": status,
            "exit_code": exit_code,
            "output_log": output_log,
            "error": error,
        }
        return self._request("POST", f"/experiments/{project_id}/runs/{run_id}/finalize", payload)

    def add_alert_rule(
        self,
        project_id: str,
        run_id: str,
        metric_name: str,
        condition: str = ">",
        threshold: float = 0.0,
        severity: str = "warning",
        action: str = "notify",
    ) -> Dict[str, Any]:
        """Configure a real-time watchdog alert rule on the run."""
        payload = {
            "metric_name": metric_name,
            "condition": condition,
            "threshold": threshold,
            "severity": severity,
            "action": action,
        }
        return self._request("POST", f"/experiments/{project_id}/runs/{run_id}/alerts", payload)

    def get_run(self, project_id: str, run_id: str) -> Dict[str, Any]:
        """Fetch full run details."""
        return self._request("GET", f"/experiments/{project_id}/runs/{run_id}")
