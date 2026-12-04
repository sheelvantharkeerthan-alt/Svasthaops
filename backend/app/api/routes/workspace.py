from fastapi import APIRouter, HTTPException, Depends, status
from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
from bson import ObjectId
from app.core.database import get_database
from app.core.security import get_current_user
from app.models.workspace import WorkspaceResponse, WorkspaceOpenRequest, WorkspaceStatusEnum, ComputeTierEnum
from app.services.workspace_manager import (
    WorkspaceLifecycleService,
    WorkspaceNotebookService,
    WorkspaceEnvironmentService,
    WorkspaceExecutionService,
    WorkspaceDatasetService,
    WorkspaceCheckpointService,
    WorkspaceJobHandoffService,
    WorkspaceObservabilityService,
    WorkspaceCollaborationService
)

router = APIRouter(prefix="/workspace", tags=["Workspace"])

# ── Task → algorithms registry ─────────────────────────────────────────────

TASK_CONFIG = {
    "classification": {
        "label": "Classification",
        "description": "Predict a discrete category (e.g. spam/not spam, digit recognition)",
        "icon": "layers",
        "datasets": ["iris", "digits", "wine", "breast_cancer"],
        "frameworks": {
            "sklearn": {
                "algorithms": [
                    {
                        "id": "random_forest",
                        "label": "Random Forest",
                        "description": "Ensemble of decision trees — robust, handles non-linearity well",
                        "complexity": "medium",
                        "params": [
                            {"key": "n_estimators", "label": "Number of Trees", "type": "int", "default": 100, "min": 10, "max": 500},
                            {"key": "max_depth", "label": "Max Depth", "type": "int", "default": 10, "min": 1, "max": 30},
                            {"key": "min_samples_split", "label": "Min Samples Split", "type": "int", "default": 2, "min": 2, "max": 20},
                        ],
                    },
                    {
                        "id": "gradient_boosting",
                        "label": "Gradient Boosting",
                        "description": "Boosting ensemble — high accuracy on tabular data",
                        "complexity": "high",
                        "params": [
                            {"key": "n_estimators", "label": "Estimators", "type": "int", "default": 100, "min": 10, "max": 500},
                            {"key": "learning_rate", "label": "Learning Rate", "type": "float", "default": 0.1, "min": 0.001, "max": 1.0, "step": 0.01},
                            {"key": "max_depth", "label": "Max Depth", "type": "int", "default": 3, "min": 1, "max": 10},
                        ],
                    },
                    {
                        "id": "svm",
                        "label": "Support Vector Machine",
                        "description": "Maximises margin between classes — works well on high-dimensional data",
                        "complexity": "medium",
                        "params": [
                            {"key": "C", "label": "Regularisation (C)", "type": "float", "default": 1.0, "min": 0.001, "max": 100.0, "step": 0.1},
                            {"key": "kernel", "label": "Kernel", "type": "select", "default": "rbf", "options": ["linear", "rbf", "poly", "sigmoid"]},
                        ],
                    },
                    {
                        "id": "logistic_regression",
                        "label": "Logistic Regression",
                        "description": "Fast, interpretable linear classifier — good baseline",
                        "complexity": "low",
                        "params": [
                            {"key": "C", "label": "Inverse Regularisation (C)", "type": "float", "default": 1.0, "min": 0.001, "max": 100.0, "step": 0.1},
                            {"key": "max_iter", "label": "Max Iterations", "type": "int", "default": 200, "min": 50, "max": 2000},
                        ],
                    },
                    {
                        "id": "knn",
                        "label": "K-Nearest Neighbours",
                        "description": "Non-parametric — classifies by majority vote of k neighbours",
                        "complexity": "low",
                        "params": [
                            {"key": "n_neighbors", "label": "K Neighbours", "type": "int", "default": 5, "min": 1, "max": 50},
                            {"key": "weights", "label": "Weights", "type": "select", "default": "uniform", "options": ["uniform", "distance"]},
                        ],
                    },
                    {
                        "id": "decision_tree",
                        "label": "Decision Tree",
                        "description": "Interpretable tree of if/else rules — easy to visualise",
                        "complexity": "low",
                        "params": [
                            {"key": "max_depth", "label": "Max Depth", "type": "int", "default": 5, "min": 1, "max": 30},
                            {"key": "criterion", "label": "Criterion", "type": "select", "default": "gini", "options": ["gini", "entropy", "log_loss"]},
                        ],
                    },
                    {
                        "id": "naive_bayes",
                        "label": "Naive Bayes",
                        "description": "Probabilistic classifier — extremely fast, assumes feature independence",
                        "complexity": "low",
                        "params": [],
                    },
                    {
                        "id": "mlp",
                        "label": "Neural Network (MLP)",
                        "description": "Multi-layer perceptron — sklearn's neural network implementation",
                        "complexity": "high",
                        "params": [
                            {"key": "max_iter", "label": "Max Iterations", "type": "int", "default": 200, "min": 50, "max": 1000},
                            {"key": "learning_rate_init", "label": "Learning Rate", "type": "float", "default": 0.001, "min": 0.0001, "max": 0.1, "step": 0.0001},
                        ],
                    },
                ],
            },
            "pytorch": {
                "algorithms": [
                    {"id": "neural_net", "label": "Neural Network", "description": "2-layer feedforward network with ReLU", "complexity": "high",
                     "params": [
                         {"key": "epochs", "label": "Epochs", "type": "int", "default": 50, "min": 5, "max": 200},
                         {"key": "learning_rate", "label": "Learning Rate", "type": "float", "default": 0.001, "min": 0.0001, "max": 0.1, "step": 0.0001},
                         {"key": "batch_size", "label": "Batch Size", "type": "int", "default": 32, "min": 8, "max": 256},
                         {"key": "hidden_size", "label": "Hidden Size", "type": "int", "default": 64, "min": 16, "max": 512},
                     ]},
                    {"id": "deep_net", "label": "Deep Neural Network", "description": "3-layer deep network with BatchNorm + Dropout", "complexity": "high",
                     "params": [
                         {"key": "epochs", "label": "Epochs", "type": "int", "default": 80, "min": 10, "max": 300},
                         {"key": "learning_rate", "label": "Learning Rate", "type": "float", "default": 0.001, "min": 0.0001, "max": 0.1, "step": 0.0001},
                         {"key": "batch_size", "label": "Batch Size", "type": "int", "default": 32, "min": 8, "max": 256},
                         {"key": "hidden_size", "label": "Hidden Size", "type": "int", "default": 128, "min": 32, "max": 512},
                     ]},
                ],
            },
            "tensorflow": {
                "algorithms": [
                    {"id": "neural_net", "label": "Keras Neural Network", "description": "Sequential model with Dense + Dropout layers", "complexity": "high",
                     "params": [
                         {"key": "epochs", "label": "Epochs", "type": "int", "default": 50, "min": 5, "max": 200},
                         {"key": "learning_rate", "label": "Learning Rate", "type": "float", "default": 0.001, "min": 0.0001, "max": 0.1, "step": 0.0001},
                         {"key": "batch_size", "label": "Batch Size", "type": "int", "default": 32, "min": 8, "max": 256},
                         {"key": "hidden_size", "label": "Hidden Size", "type": "int", "default": 64, "min": 16, "max": 512},
                     ]},
                ],
            },
        },
    },
    "regression": {
        "label": "Regression",
        "description": "Predict a continuous numeric value (e.g. house prices, energy consumption)",
        "icon": "trending-up",
        "datasets": ["diabetes", "california_housing"],
        "frameworks": {
            "sklearn": {
                "algorithms": [
                    {"id": "linear_regression", "label": "Linear Regression", "description": "Simple interpretable baseline — assumes linear relationship", "complexity": "low", "params": []},
                    {"id": "ridge", "label": "Ridge Regression", "description": "L2-regularised linear regression — prevents overfitting", "complexity": "low",
                     "params": [{"key": "alpha", "label": "Alpha (L2 strength)", "type": "float", "default": 1.0, "min": 0.001, "max": 100.0, "step": 0.1}]},
                    {"id": "lasso", "label": "Lasso Regression", "description": "L1-regularised — performs feature selection via sparsity", "complexity": "low",
                     "params": [{"key": "alpha", "label": "Alpha (L1 strength)", "type": "float", "default": 1.0, "min": 0.001, "max": 100.0, "step": 0.1}]},
                    {"id": "random_forest_regressor", "label": "Random Forest Regressor", "description": "Ensemble of regression trees", "complexity": "medium",
                     "params": [
                         {"key": "n_estimators", "label": "Number of Trees", "type": "int", "default": 100, "min": 10, "max": 500},
                         {"key": "max_depth", "label": "Max Depth", "type": "int", "default": 10, "min": 1, "max": 30},
                     ]},
                    {"id": "gradient_boosting_regressor", "label": "Gradient Boosting Regressor", "description": "Boosting ensemble for regression", "complexity": "high",
                     "params": [
                         {"key": "n_estimators", "label": "Estimators", "type": "int", "default": 100, "min": 10, "max": 500},
                         {"key": "learning_rate", "label": "Learning Rate", "type": "float", "default": 0.1, "min": 0.001, "max": 1.0, "step": 0.01},
                         {"key": "max_depth", "label": "Max Depth", "type": "int", "default": 3, "min": 1, "max": 10},
                     ]},
                    {"id": "svr", "label": "Support Vector Regressor", "description": "SVR with kernel trick for non-linear regression", "complexity": "medium",
                     "params": [
                         {"key": "C", "label": "Regularisation (C)", "type": "float", "default": 1.0, "min": 0.001, "max": 100.0, "step": 0.1},
                         {"key": "kernel", "label": "Kernel", "type": "select", "default": "rbf", "options": ["linear", "rbf", "poly"]},
                     ]},
                ],
            },
        },
    },
    "clustering": {
        "label": "Clustering",
        "description": "Discover hidden groups in unlabelled data (e.g. customer segmentation)",
        "icon": "git-fork",
        "datasets": ["iris", "digits", "wine", "breast_cancer", "california_housing"],
        "frameworks": {
            "sklearn": {
                "algorithms": [
                    {"id": "kmeans", "label": "K-Means", "description": "Partitions data into k clusters by minimising inertia", "complexity": "low",
                     "params": [
                         {"key": "n_clusters", "label": "Number of Clusters (k)", "type": "int", "default": 3, "min": 2, "max": 20},
                         {"key": "n_init", "label": "Random Initialisations", "type": "int", "default": 10, "min": 1, "max": 20},
                         {"key": "max_iter", "label": "Max Iterations", "type": "int", "default": 300, "min": 50, "max": 1000},
                     ]},
                    {"id": "dbscan", "label": "DBSCAN", "description": "Density-based — finds arbitrary shapes, marks outliers as noise", "complexity": "medium",
                     "params": [
                         {"key": "eps", "label": "Epsilon (neighbourhood radius)", "type": "float", "default": 0.5, "min": 0.01, "max": 5.0, "step": 0.05},
                         {"key": "min_samples", "label": "Min Samples", "type": "int", "default": 5, "min": 1, "max": 50},
                     ]},
                    {"id": "agglomerative", "label": "Agglomerative Clustering", "description": "Hierarchical bottom-up merging of clusters", "complexity": "medium",
                     "params": [
                         {"key": "n_clusters", "label": "Number of Clusters", "type": "int", "default": 3, "min": 2, "max": 20},
                         {"key": "linkage", "label": "Linkage", "type": "select", "default": "ward", "options": ["ward", "complete", "average", "single"]},
                     ]},
                    {"id": "gaussian_mixture", "label": "Gaussian Mixture Model", "description": "Probabilistic model — soft cluster assignments", "complexity": "high",
                     "params": [
                         {"key": "n_components", "label": "Number of Components", "type": "int", "default": 3, "min": 2, "max": 20},
                         {"key": "covariance_type", "label": "Covariance Type", "type": "select", "default": "full", "options": ["full", "tied", "diag", "spherical"]},
                     ]},
                    {"id": "spectral", "label": "Spectral Clustering", "description": "Graph-based — excels at complex cluster shapes", "complexity": "high",
                     "params": [
                         {"key": "n_clusters", "label": "Number of Clusters", "type": "int", "default": 3, "min": 2, "max": 20},
                         {"key": "affinity", "label": "Affinity", "type": "select", "default": "rbf", "options": ["rbf", "nearest_neighbors"]},
                     ]},
                    {"id": "birch", "label": "BIRCH", "description": "Memory-efficient hierarchical clustering for large datasets", "complexity": "low",
                     "params": [
                         {"key": "n_clusters", "label": "Number of Clusters", "type": "int", "default": 3, "min": 2, "max": 20},
                         {"key": "threshold", "label": "Threshold", "type": "float", "default": 0.5, "min": 0.01, "max": 5.0, "step": 0.05},
                     ]},
                ],
            },
        },
    },
}


# ── Pydantic models ────────────────────────────────────────────────────────
class WorkspaceSessionCreate(BaseModel):
    name: str = Field(..., min_length=1)
    description: Optional[str] = ""
    project_id: str
    task: str           # classification | regression | clustering
    framework: str
    algorithm: str
    dataset_name: str
    test_size: float = Field(default=0.2, ge=0.05, le=0.5)
    hyperparameters: Dict[str, Any] = Field(default_factory=dict)


# ── Routes ─────────────────────────────────────────────────────────────────

@router.get("/tasks")
async def list_tasks(current_user: dict = Depends(get_current_user)):
    """Return task config (task types → algorithms → param schemas)."""
    return TASK_CONFIG


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
async def create_session(
    body: WorkspaceSessionCreate,
    current_user: dict = Depends(get_current_user),
):
    """
    Create a workspace session:
    1. Create an Experiment record
    2. Submit a Celery training job
    3. Return both IDs so the frontend can poll the job
    """
    db = get_database()
    now = datetime.now(timezone.utc)

    # Validate task / framework / algorithm
    task_cfg = TASK_CONFIG.get(body.task)
    if not task_cfg:
        raise HTTPException(400, f"Unknown task: {body.task}")
    fw_cfg = task_cfg["frameworks"].get(body.framework)
    if not fw_cfg:
        raise HTTPException(400, f"Framework '{body.framework}' not available for task '{body.task}'")
    algo_ids = [a["id"] for a in fw_cfg["algorithms"]]
    if body.algorithm not in algo_ids:
        raise HTTPException(400, f"Algorithm '{body.algorithm}' not available")

    # Create experiment
    exp_doc = {
        "name": body.name,
        "description": body.description or "",
        "project_id": body.project_id,
        "status": "created",
        "params": body.hyperparameters,
        "metrics": {},
        "tags": [body.task, body.framework, body.algorithm, body.dataset_name],
        "user_id": current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    exp_result = await db.experiments.insert_one(exp_doc)
    experiment_id = str(exp_result.inserted_id)

    # Create training job
    job_doc = {
        "experiment_id": experiment_id,
        "project_id": body.project_id,
        "framework": body.framework,
        "algorithm": body.algorithm,
        "hyperparameters": body.hyperparameters,
        "dataset": {"name": body.dataset_name, "test_size": body.test_size, "random_state": 42},
        "description": f"[Workspace] {body.name}",
        "status": "queued",
        "progress": 0.0,
        "current_epoch": None,
        "total_epochs": None,
        "logs": [],
        "metrics": {},
        "error_message": None,
        "model_path": None,
        "task_id": None,
        "task_type": body.task,          # <-- new field
        "user_id": current_user["id"],
        "started_at": None,
        "completed_at": None,
        "created_at": now,
        "duration": None,
    }
    job_result = await db.training_jobs.insert_one(job_doc)
    job_id = str(job_result.inserted_id)

    # Update experiment with job id
    await db.experiments.update_one(
        {"_id": ObjectId(experiment_id)},
        {"$set": {"training_job_id": job_id, "updated_at": now}}
    )

    # Submit to Celery
    from app.workers.training_tasks import run_training
    celery_task = run_training.delay(job_id)

    await db.training_jobs.update_one(
        {"_id": ObjectId(job_id)},
        {"$set": {"task_id": celery_task.id}}
    )

    return {
        "session_id": job_id,
        "experiment_id": experiment_id,
        "job_id": job_id,
        "task_id": celery_task.id,
        "status": "queued",
    }


@router.get("/sessions/{job_id}")
async def get_session(job_id: str, current_user: dict = Depends(get_current_user)):
    """Get workspace session = training job + experiment info."""
    db = get_database()
    try:
        job = await db.training_jobs.find_one({"_id": ObjectId(job_id)})
    except Exception:
        raise HTTPException(400, "Invalid session ID")
    if not job:
        raise HTTPException(404, "Session not found")

    # Also fetch experiment metrics
    metrics_list = await db.experiment_metrics.find(
        {"experiment_id": job["experiment_id"]}
    ).sort("timestamp", 1).to_list(2000)

    # Group by metric key → step series
    history: Dict[str, list] = {}
    for m in metrics_list:
        k = m["key"]
        if k not in history:
            history[k] = []
        history[k].append({"step": m.get("step"), "value": m["value"]})

    return {
        "id": str(job["_id"]),
        "experiment_id": job["experiment_id"],
        "framework": job["framework"],
        "algorithm": job["algorithm"],
        "dataset": job.get("dataset", {}),
        "hyperparameters": job.get("hyperparameters", {}),
        "task_type": job.get("task_type", "classification"),
        "status": job.get("status", "queued"),
        "progress": job.get("progress", 0),
        "current_epoch": job.get("current_epoch"),
        "total_epochs": job.get("total_epochs"),
        "logs": job.get("logs", []),
        "metrics": job.get("metrics", {}),
        "metric_history": history,
        "error_message": job.get("error_message"),
        "model_path": job.get("model_path"),
        "started_at": job.get("started_at"),
        "completed_at": job.get("completed_at"),
        "created_at": job.get("created_at"),
        "duration": job.get("duration"),
    }


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 0: PERSISTENT WORKSPACE CONTAINER LIFECYCLE
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/{project_id}/open", response_model=WorkspaceResponse)
async def open_workspace_container(
    project_id: str,
    req: Optional[WorkspaceOpenRequest] = None,
    current_user: dict = Depends(get_current_user)
):
    """
    Open or resume the persistent workspace container for a project:
    - Provisions isolated container runtime attached to persistent volume
    - Recovers state from hibernation if suspended
    - Seeds default templates if brand new
    """
    tier = req.compute_tier if req else ComputeTierEnum.CPU_SMALL
    force = req.force_restart if req else False
    try:
        return await WorkspaceLifecycleService.open_or_resume(
            project_id=project_id,
            user_id=current_user["id"],
            compute_tier=tier,
            force_restart=force
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to provision container: {str(e)}")


@router.get("/{project_id}/status", response_model=WorkspaceResponse)
async def get_workspace_container_status(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get live workspace container status, uptime, volume usage, and idle watchdog metrics."""
    try:
        return await WorkspaceLifecycleService.get_status(
            project_id=project_id,
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/hibernate", response_model=WorkspaceResponse)
async def hibernate_workspace_container(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Suspend compute and hibernate container while preserving all volume files on disk."""
    try:
        return await WorkspaceLifecycleService.hibernate(
            project_id=project_id,
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/heartbeat")
async def workspace_heartbeat(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Send active ping to reset the idle timeout watchdog."""
    return await WorkspaceLifecycleService.touch_heartbeat(
        project_id=project_id,
        user_id=current_user["id"]
    )


@router.post("/{project_id}/restart", response_model=WorkspaceResponse)
async def restart_workspace_container(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Simulate container crash recovery / restart."""
    try:
        return await WorkspaceLifecycleService.restart_recovery(
            project_id=project_id,
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 1: VOLUME FILE TREE & CODE EDITOR REST APIS
# ─────────────────────────────────────────────────────────────────────────────

class FileSaveRequest(BaseModel):
    path: str
    content: str


class FileCreateRequest(BaseModel):
    path: str
    is_directory: bool = False


@router.get("/{project_id}/files")
async def get_workspace_files(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Retrieve the live hierarchical file tree of the project's persistent volume."""
    try:
        return await WorkspaceLifecycleService.get_file_tree(
            project_id=project_id,
            user_id=current_user["id"]
        )
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{project_id}/files/content")
async def read_workspace_file_content(
    project_id: str,
    path: str,
    current_user: dict = Depends(get_current_user)
):
    """Fetch text content of a file from the persistent volume for the editor."""
    try:
        return await WorkspaceLifecycleService.read_file(
            project_id=project_id,
            relative_path=path,
            user_id=current_user["id"]
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/files/save")
async def save_workspace_file_content(
    project_id: str,
    req: FileSaveRequest,
    current_user: dict = Depends(get_current_user)
):
    """Save code editor modifications directly into the persistent volume disk."""
    try:
        return await WorkspaceLifecycleService.save_file(
            project_id=project_id,
            relative_path=req.path,
            content=req.content,
            user_id=current_user["id"]
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/files/create")
async def create_workspace_file_or_dir(
    project_id: str,
    req: FileCreateRequest,
    current_user: dict = Depends(get_current_user)
):
    """Create a new file or directory inside the persistent volume."""
    try:
        return await WorkspaceLifecycleService.create_node(
            project_id=project_id,
            relative_path=req.path,
            is_dir=req.is_directory,
            user_id=current_user["id"]
        )
    except FileExistsError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{project_id}/files/delete")
async def delete_workspace_file_or_dir(
    project_id: str,
    path: str,
    current_user: dict = Depends(get_current_user)
):
    """Delete a file or folder from the persistent volume."""
    try:
        return await WorkspaceLifecycleService.delete_node(
            project_id=project_id,
            relative_path=path,
            user_id=current_user["id"]
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 2: INTEGRATED TERMINAL REST APIS
# ─────────────────────────────────────────────────────────────────────────────

class TerminalExecRequest(BaseModel):
    command: str
    session_id: Optional[str] = "term-1"


@router.post("/{project_id}/terminal/exec")
async def execute_workspace_terminal_command(
    project_id: str,
    req: TerminalExecRequest,
    current_user: dict = Depends(get_current_user)
):
    """Execute a shell command inside the workspace container volume environment."""
    try:
        return await WorkspaceLifecycleService.execute_terminal_command(
            project_id=project_id,
            command=req.command,
            user_id=current_user["id"],
            session_id=req.session_id or "term-1"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Terminal execution failed: {str(e)}")


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 3: INTERACTIVE JUPYTER NOTEBOOK REST APIS
# ─────────────────────────────────────────────────────────────────────────────

class NotebookCellExecRequest(BaseModel):
    code: str
    session_id: Optional[str] = "default"
    cell_index: Optional[int] = 0


class NotebookSaveRequest(BaseModel):
    path: str
    cells: List[Dict[str, Any]]
    metadata: Optional[Dict[str, Any]] = None


@router.post("/{project_id}/notebook/execute-cell")
async def execute_notebook_cell_route(
    project_id: str,
    req: NotebookCellExecRequest,
    current_user: dict = Depends(get_current_user)
):
    """Execute a notebook cell in the persistent container kernel runtime."""
    try:
        return await WorkspaceNotebookService.execute_cell(
            project_id=project_id,
            code=req.code,
            session_id=req.session_id or "default",
            cell_index=req.cell_index or 0,
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Cell execution failed: {str(e)}")


@router.post("/{project_id}/notebook/restart-kernel")
async def restart_notebook_kernel_route(
    project_id: str,
    session_id: Optional[str] = "default",
    current_user: dict = Depends(get_current_user)
):
    """Restart notebook kernel session and clear variable namespace."""
    try:
        return await WorkspaceNotebookService.restart_kernel(
            project_id=project_id,
            session_id=session_id or "default",
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to restart kernel: {str(e)}")


@router.get("/{project_id}/notebook/content")
async def get_notebook_content_route(
    project_id: str,
    path: str,
    current_user: dict = Depends(get_current_user)
):
    """Fetch parsed structured .ipynb notebook cells."""
    try:
        return await WorkspaceNotebookService.read_notebook(
            project_id=project_id,
            relative_path=path,
            user_id=current_user["id"]
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/notebook/save")
async def save_notebook_content_route(
    project_id: str,
    req: NotebookSaveRequest,
    current_user: dict = Depends(get_current_user)
):
    """Serialize and save notebook cells to .ipynb persistent volume file."""
    try:
        return await WorkspaceNotebookService.save_notebook(
            project_id=project_id,
            relative_path=req.path,
            cells=req.cells,
            metadata=req.metadata,
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save notebook: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 4: WORKSPACE ENVIRONMENT & PACKAGE REST APIS
# ─────────────────────────────────────────────────────────────

class PackageInstallRequest(BaseModel):
    package_name: str
    add_to_requirements: bool = True


class ComputeTierSwitchRequest(BaseModel):
    compute_tier: str


@router.get("/{project_id}/environment/packages")
async def get_workspace_packages_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """List installed Python packages and check against requirements.txt."""
    try:
        return await WorkspaceEnvironmentService.get_installed_packages(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list packages: {str(e)}")


@router.get("/{project_id}/environment/drift")
async def get_workspace_drift_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Detect requirements.txt drift against runtime container environment."""
    try:
        return await WorkspaceEnvironmentService.check_requirements_drift(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to check drift: {str(e)}")


@router.post("/{project_id}/environment/install")
async def install_package_route(
    project_id: str,
    req: PackageInstallRequest,
    current_user: dict = Depends(get_current_user)
):
    """Install package into container environment with optional requirements.txt append."""
    try:
        return await WorkspaceEnvironmentService.install_package(
            project_id=project_id,
            package_name=req.package_name,
            add_to_reqs=req.add_to_requirements
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to install package: {str(e)}")


@router.post("/{project_id}/environment/sync-requirements")
async def sync_requirements_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Sync and generate clean requirements.txt matching container runtime."""
    try:
        return await WorkspaceEnvironmentService.sync_requirements(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to sync requirements: {str(e)}")


@router.post("/{project_id}/environment/switch-tier", response_model=WorkspaceResponse)
async def switch_compute_tier_route(
    project_id: str,
    req: ComputeTierSwitchRequest,
    current_user: dict = Depends(get_current_user)
):
    """Dynamically switch compute tier (e.g. CPU Small -> GPU T4) while preserving volume."""
    try:
        return await WorkspaceEnvironmentService.switch_compute_tier(
            project_id=project_id,
            new_tier=req.compute_tier,
            user_id=current_user["id"]
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to switch compute tier: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 5: SCRIPT RUN & DEBUG REST APIS
# ─────────────────────────────────────────────────────────────

class ScriptRunRequest(BaseModel):
    file_path: str
    cli_args: Optional[str] = ""


class ExecutionStopRequest(BaseModel):
    execution_id: str


@router.post("/{project_id}/execution/run")
async def run_workspace_script_route(
    project_id: str,
    req: ScriptRunRequest,
    current_user: dict = Depends(get_current_user)
):
    """Execute target Python script in the persistent container environment."""
    try:
        return await WorkspaceExecutionService.run_script(
            project_id=project_id,
            file_path=req.file_path,
            cli_args=req.cli_args or "",
            user_id=current_user["id"]
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Script execution failed: {str(e)}")


@router.post("/{project_id}/execution/stop")
async def stop_workspace_script_route(
    project_id: str,
    req: ExecutionStopRequest,
    current_user: dict = Depends(get_current_user)
):
    """Cancel / interrupt running script execution process."""
    try:
        return await WorkspaceExecutionService.stop_execution(
            project_id=project_id,
            execution_id=req.execution_id
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to stop execution: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 6: DATASET BROWSER REST APIS
# ─────────────────────────────────────────────────────────────

@router.get("/{project_id}/datasets")
async def list_workspace_datasets_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """List all detected dataset files in the workspace volume."""
    try:
        return await WorkspaceDatasetService.list_workspace_datasets(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list datasets: {str(e)}")


@router.get("/{project_id}/datasets/preview")
async def preview_workspace_dataset_route(
    project_id: str,
    file_path: str,
    limit: int = 50,
    current_user: dict = Depends(get_current_user)
):
    """Get rich schema, column stats, rows preview, and Python loading snippets for a dataset."""
    try:
        return await WorkspaceDatasetService.preview_dataset(
            project_id=project_id,
            relative_path=file_path,
            limit=limit
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to preview dataset: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 7: CHECKPOINTS & VERSIONING REST APIS
# ─────────────────────────────────────────────────────────────

class CheckpointCreateRequest(BaseModel):
    name: str
    description: Optional[str] = ""
    trigger_type: Optional[str] = "manual"


@router.get("/{project_id}/checkpoints")
async def list_workspace_checkpoints_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """List all saved snapshot versions / checkpoints for project."""
    try:
        return await WorkspaceCheckpointService.list_checkpoints(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list checkpoints: {str(e)}")


@router.post("/{project_id}/checkpoints")
async def create_workspace_checkpoint_route(
    project_id: str,
    req: CheckpointCreateRequest,
    current_user: dict = Depends(get_current_user)
):
    """Create a persistent snapshot version of current workspace volume."""
    try:
        return await WorkspaceCheckpointService.create_checkpoint(
            project_id=project_id,
            name=req.name,
            description=req.description or "",
            trigger_type=req.trigger_type or "manual",
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create checkpoint: {str(e)}")


@router.get("/{project_id}/checkpoints/{checkpoint_id}/diff")
async def get_checkpoint_diff_route(
    project_id: str,
    checkpoint_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Calculate file additions/modifications/deletions between checkpoint and live workspace."""
    try:
        return await WorkspaceCheckpointService.get_checkpoint_diff(
            project_id=project_id,
            checkpoint_id=checkpoint_id
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to compute diff: {str(e)}")


@router.post("/{project_id}/checkpoints/{checkpoint_id}/restore")
async def restore_workspace_checkpoint_route(
    project_id: str,
    checkpoint_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Revert workspace volume to the selected checkpoint snapshot."""
    try:
        return await WorkspaceCheckpointService.restore_checkpoint(
            project_id=project_id,
            checkpoint_id=checkpoint_id,
            user_id=current_user["id"]
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to restore checkpoint: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 8: "RUN AS JOB" HANDOFF REST APIS
# ─────────────────────────────────────────────────────────────

class JobSubmissionRequest(BaseModel):
    entry_point: str
    compute_tier: Optional[str] = "cpu_small"
    cli_args: Optional[str] = ""
    hyperparameters: Optional[Dict[str, Any]] = None
    experiment_name: Optional[str] = ""


@router.post("/{project_id}/jobs/submit")
async def submit_workspace_job_route(
    project_id: str,
    req: JobSubmissionRequest,
    current_user: dict = Depends(get_current_user)
):
    """Escalate interactive workspace code to background training job with immutable snapshot."""
    try:
        return await WorkspaceJobHandoffService.submit_job(
            project_id=project_id,
            entry_point=req.entry_point,
            compute_tier=req.compute_tier or "cpu_small",
            cli_args=req.cli_args or "",
            hyperparameters=req.hyperparameters or {},
            experiment_name=req.experiment_name or "",
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to submit training job: {str(e)}")


@router.get("/{project_id}/jobs")
async def list_workspace_jobs_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """List all training runs / jobs submitted from this workspace."""
    try:
        return await WorkspaceJobHandoffService.list_jobs(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list jobs: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 9: OBSERVABILITY & TELEMETRY REST APIS
# ─────────────────────────────────────────────────────────────

@router.get("/{project_id}/observability/metrics")
async def get_workspace_live_metrics_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get instantaneous hardware utilization metrics (CPU, RAM, GPU, Disk)."""
    try:
        return await WorkspaceObservabilityService.get_live_metrics(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get metrics: {str(e)}")


@router.get("/{project_id}/observability/logs")
async def get_workspace_logs_route(
    project_id: str,
    limit: int = 100,
    current_user: dict = Depends(get_current_user)
):
    """Get aggregated execution stdout/stderr logs and container events."""
    try:
        return await WorkspaceObservabilityService.get_workspace_logs(project_id, limit=limit)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get logs: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 10: COLLABORATION & PRESENCE REST APIS
# ─────────────────────────────────────────────────────────────

class PresencePingRequest(BaseModel):
    active_file: Optional[str] = "train.py"


class CommentCreateRequest(BaseModel):
    file_path: str
    line_number: int
    text: str


@router.post("/{project_id}/collaboration/presence")
async def ping_presence_route(
    project_id: str,
    req: PresencePingRequest,
    current_user: dict = Depends(get_current_user)
):
    """Update collaborator heartbeat and return active collaborators."""
    try:
        user_name = current_user.get("full_name") or current_user.get("email") or "Collaborator"
        return await WorkspaceCollaborationService.ping_presence(
            project_id=project_id,
            user_id=current_user["id"],
            user_name=user_name,
            active_file=req.active_file or "train.py"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Presence ping failed: {str(e)}")


@router.get("/{project_id}/collaboration/presence")
async def get_presence_route(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """List active collaborators in workspace."""
    try:
        return await WorkspaceCollaborationService.get_presence(project_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get presence: {str(e)}")


@router.post("/{project_id}/collaboration/comments")
async def add_workspace_comment_route(
    project_id: str,
    req: CommentCreateRequest,
    current_user: dict = Depends(get_current_user)
):
    """Add inline code review comment tied to file and line."""
    try:
        user_name = current_user.get("full_name") or current_user.get("email") or "Team Member"
        return await WorkspaceCollaborationService.add_comment(
            project_id=project_id,
            file_path=req.file_path,
            line_number=req.line_number,
            text=req.text,
            user_id=current_user["id"],
            user_name=user_name
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to add comment: {str(e)}")


@router.get("/{project_id}/collaboration/comments")
async def list_workspace_comments_route(
    project_id: str,
    file_path: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    """List code review comments for workspace or specific file."""
    try:
        return await WorkspaceCollaborationService.list_comments(project_id, file_path=file_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list comments: {str(e)}")


@router.post("/{project_id}/collaboration/comments/{comment_id}/resolve")
async def resolve_workspace_comment_route(
    project_id: str,
    comment_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Mark review comment as resolved."""
    try:
        return await WorkspaceCollaborationService.resolve_comment(
            project_id=project_id,
            comment_id=comment_id,
            user_id=current_user["id"]
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to resolve comment: {str(e)}")

