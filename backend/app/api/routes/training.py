from fastapi import APIRouter, HTTPException, Depends, Query, status
from datetime import datetime, timezone
from typing import List, Optional
from bson import ObjectId
from app.core.database import get_database
from app.core.security import get_current_user
from app.models.training import TrainingJobCreate, TrainingJobResponse, ExperimentComparison

router = APIRouter(prefix="/training", tags=["Training"])


SUPPORTED_FRAMEWORKS = {
    "sklearn": {
        "algorithms": [
            "random_forest", "logistic_regression", "svm", "gradient_boosting",
            "knn", "decision_tree", "naive_bayes", "mlp",
            "linear_regression", "ridge", "lasso", "svr",
            "random_forest_regressor", "gradient_boosting_regressor",
        ],
        "default_hyperparameters": {
            "random_forest": {"n_estimators": 100, "max_depth": 10},
            "logistic_regression": {"max_iter": 200, "C": 1.0},
            "svm": {"C": 1.0, "kernel": "rbf"},
            "gradient_boosting": {"n_estimators": 100, "learning_rate": 0.1, "max_depth": 3},
            "knn": {"n_neighbors": 5},
            "decision_tree": {"max_depth": 10},
            "naive_bayes": {},
            "mlp": {"hidden_layer_sizes": [100, 50], "max_iter": 200},
        },
    },
    "pytorch": {
        "algorithms": ["neural_net", "deep_net", "logistic"],
        "default_hyperparameters": {
            "neural_net": {"epochs": 50, "learning_rate": 0.001, "batch_size": 32, "hidden_size": 64},
            "deep_net": {"epochs": 80, "learning_rate": 0.001, "batch_size": 32, "hidden_size": 128},
            "logistic": {"epochs": 30, "learning_rate": 0.01, "batch_size": 32},
        },
    },
    "tensorflow": {
        "algorithms": ["neural_net", "deep_net", "logistic"],
        "default_hyperparameters": {
            "neural_net": {"epochs": 50, "learning_rate": 0.001, "batch_size": 32, "hidden_size": 64},
            "deep_net": {"epochs": 80, "learning_rate": 0.001, "batch_size": 32, "hidden_size": 128},
            "logistic": {"epochs": 30, "learning_rate": 0.01, "batch_size": 32},
        },
    },
}

AVAILABLE_DATASETS = [
    {"name": "iris", "description": "150 samples, 4 features, 3 classes (flower classification)", "task": "classification"},
    {"name": "digits", "description": "1797 samples, 64 features, 10 classes (digit recognition)", "task": "classification"},
    {"name": "wine", "description": "178 samples, 13 features, 3 classes (wine quality)", "task": "classification"},
    {"name": "breast_cancer", "description": "569 samples, 30 features, 2 classes (tumor diagnosis)", "task": "classification"},
    {"name": "diabetes", "description": "442 samples, 10 features (disease progression)", "task": "regression"},
    {"name": "california_housing", "description": "20640 samples, 8 features (house prices)", "task": "regression"},
]


@router.get("/frameworks")
async def list_frameworks(current_user: dict = Depends(get_current_user)):
    """List supported ML frameworks with their algorithms and default hyperparameters."""
    return SUPPORTED_FRAMEWORKS


@router.get("/datasets")
async def list_datasets(current_user: dict = Depends(get_current_user)):
    """List available built-in datasets."""
    return AVAILABLE_DATASETS


@router.post("/jobs", response_model=TrainingJobResponse, status_code=status.HTTP_201_CREATED)
async def submit_training_job(
    job_data: TrainingJobCreate, current_user: dict = Depends(get_current_user)
):
    """Submit a new training job to the queue."""
    db = get_database()
    now = datetime.now(timezone.utc)

    # Validate framework and algorithm
    framework_config = SUPPORTED_FRAMEWORKS.get(job_data.framework)
    if not framework_config:
        raise HTTPException(status_code=400, detail=f"Unsupported framework: {job_data.framework}")

    if job_data.algorithm not in framework_config["algorithms"]:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown algorithm '{job_data.algorithm}' for {job_data.framework}. Supported: {framework_config['algorithms']}"
        )

    # Validate experiment exists
    try:
        exp = await db.experiments.find_one({"_id": ObjectId(job_data.experiment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid experiment ID")
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    # Merge default hyperparameters with user-provided ones
    defaults = framework_config["default_hyperparameters"].get(job_data.algorithm, {})
    hyperparameters = {**defaults, **job_data.hyperparameters}

    # Create training job document
    job_doc = {
        "experiment_id": job_data.experiment_id,
        "project_id": job_data.project_id,
        "framework": job_data.framework,
        "algorithm": job_data.algorithm,
        "hyperparameters": hyperparameters,
        "dataset": job_data.dataset.model_dump(),
        "description": job_data.description or "",
        "status": "queued",
        "progress": 0.0,
        "current_epoch": None,
        "total_epochs": None,
        "logs": [],
        "metrics": {},
        "error_message": None,
        "model_path": None,
        "task_id": None,
        "user_id": current_user["id"],
        "started_at": None,
        "completed_at": None,
        "created_at": now,
        "duration": None,
    }

    result = await db.training_jobs.insert_one(job_doc)
    job_id = str(result.inserted_id)

    # Update experiment status and store hyperparameters
    await db.experiments.update_one(
        {"_id": ObjectId(job_data.experiment_id)},
        {"$set": {
            "status": "queued",
            "params": hyperparameters,
            "tags": [job_data.framework, job_data.algorithm, job_data.dataset.name],
            "updated_at": now,
        }}
    )

    # Submit to Celery
    from app.workers.training_tasks import run_training
    task = run_training.delay(job_id)

    # Store Celery task ID
    await db.training_jobs.update_one(
        {"_id": ObjectId(job_id)},
        {"$set": {"task_id": task.id}}
    )

    return TrainingJobResponse(
        id=job_id,
        experiment_id=job_data.experiment_id,
        project_id=job_data.project_id,
        task_id=task.id,
        framework=job_data.framework,
        algorithm=job_data.algorithm,
        hyperparameters=hyperparameters,
        dataset=job_data.dataset.model_dump(),
        status="queued",
        description=job_data.description or "",
        created_at=now,
    )


@router.get("/jobs", response_model=List[TrainingJobResponse])
async def list_training_jobs(
    project_id: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: int = Query(50, le=200),
    current_user: dict = Depends(get_current_user),
):
    """List training jobs with optional filters."""
    db = get_database()
    user_id = str(current_user["id"])

    user_projects = await db.projects.find({
        "$or": [{"owner_id": user_id}, {"collaborators": user_id}]
    }).to_list(500)
    user_project_ids = [str(p["_id"]) for p in user_projects]

    query: dict = {}
    if project_id:
        query["project_id"] = project_id
    else:
        if user_project_ids:
            query["$or"] = [
                {"user_id": user_id},
                {"project_id": {"$in": user_project_ids}}
            ]
        else:
            query["user_id"] = user_id

    if status_filter:
        query["status"] = status_filter

    jobs = await db.training_jobs.find(query).sort("created_at", -1).to_list(limit)

    return [
        TrainingJobResponse(
            id=str(j["_id"]),
            experiment_id=j["experiment_id"],
            project_id=j["project_id"],
            task_id=j.get("task_id"),
            framework=j["framework"],
            algorithm=j["algorithm"],
            hyperparameters=j.get("hyperparameters", {}),
            dataset=j.get("dataset", {}),
            status=j.get("status", "queued"),
            description=j.get("description", ""),
            progress=j.get("progress", 0),
            current_epoch=j.get("current_epoch"),
            total_epochs=j.get("total_epochs"),
            logs=j.get("logs", []),
            metrics=j.get("metrics", {}),
            error_message=j.get("error_message"),
            model_path=j.get("model_path"),
            started_at=j.get("started_at"),
            completed_at=j.get("completed_at"),
            created_at=j.get("created_at"),
            duration=j.get("duration"),
        )
        for j in jobs
    ]


@router.get("/jobs/{job_id}", response_model=TrainingJobResponse)
async def get_training_job(job_id: str, current_user: dict = Depends(get_current_user)):
    """Get a specific training job with full details including logs."""
    db = get_database()
    try:
        job = await db.training_jobs.find_one({"_id": ObjectId(job_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid job ID")
    if not job:
        raise HTTPException(status_code=404, detail="Training job not found")

    return TrainingJobResponse(
        id=str(job["_id"]),
        experiment_id=job["experiment_id"],
        project_id=job["project_id"],
        task_id=job.get("task_id"),
        framework=job["framework"],
        algorithm=job["algorithm"],
        hyperparameters=job.get("hyperparameters", {}),
        dataset=job.get("dataset", {}),
        status=job.get("status", "queued"),
        description=job.get("description", ""),
        progress=job.get("progress", 0),
        current_epoch=job.get("current_epoch"),
        total_epochs=job.get("total_epochs"),
        logs=job.get("logs", []),
        metrics=job.get("metrics", {}),
        error_message=job.get("error_message"),
        model_path=job.get("model_path"),
        started_at=job.get("started_at"),
        completed_at=job.get("completed_at"),
        created_at=job.get("created_at"),
        duration=job.get("duration"),
    )


@router.delete("/jobs/{job_id}")
async def cancel_training_job(job_id: str, current_user: dict = Depends(get_current_user)):
    """Cancel a training job."""
    db = get_database()
    try:
        job = await db.training_jobs.find_one({"_id": ObjectId(job_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid job ID")
    if not job:
        raise HTTPException(status_code=404, detail="Training job not found")

    if job.get("status") in ("completed", "failed", "cancelled"):
        raise HTTPException(status_code=400, detail="Job already finished")

    # Revoke Celery task
    if job.get("task_id"):
        celery_app = __import__("app.core.celery_app", fromlist=["celery_app"]).celery_app
        celery_app.control.revoke(job["task_id"], terminate=True, signal="SIGKILL")

    now = datetime.now(timezone.utc)
    await db.training_jobs.update_one(
        {"_id": ObjectId(job_id)},
        {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}}
    )

    await db.experiments.update_one(
        {"_id": ObjectId(job["experiment_id"])},
        {"$set": {"status": "failed", "ended_at": now, "updated_at": now}}
    )

    return {"message": "Training job cancelled"}


@router.post("/compare")
async def compare_experiments(
    comparison: ExperimentComparison, current_user: dict = Depends(get_current_user)
):
    """Compare multiple experiments side-by-side: params, metrics, and metric history."""
    from app.services.experiment_service import ExperimentIngestionService
    res = await ExperimentIngestionService.compare_runs("all", comparison.experiment_ids)
    if "error" in res:
        raise HTTPException(status_code=400, detail=res["error"])
    return res

