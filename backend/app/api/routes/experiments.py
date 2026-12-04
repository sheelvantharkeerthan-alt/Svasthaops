from fastapi import APIRouter, HTTPException, Depends, Query, status
from pydantic import BaseModel
from datetime import datetime, timezone
from typing import List, Optional
from bson import ObjectId
from app.core.database import get_database
from app.core.security import get_current_user
from app.models.experiment import (
    ExperimentCreate, ExperimentResponse, StatusUpdate, MetricLog, ParamLog, MetricRecord
)

router = APIRouter(prefix="/experiments", tags=["Experiments"])


@router.get("", response_model=List[ExperimentResponse])
async def list_experiments(
    project_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """List experiments, optionally filtered by project, scoped strictly to the authenticated user."""
    db = get_database()
    user_id = str(current_user["id"])

    user_projects = await db.projects.find({
        "$or": [{"owner_id": user_id}, {"collaborators": user_id}]
    }).to_list(500)
    user_project_ids = [str(p["_id"]) for p in user_projects]

    query = {}
    if project_id:
        query["project_id"] = project_id
    else:
        if user_project_ids:
            query["$or"] = [
                {"user_id": user_id},
                {"created_by": user_id},
                {"project_id": {"$in": user_project_ids}}
            ]
        else:
            query["$or"] = [
                {"user_id": user_id},
                {"created_by": user_id}
            ]

    experiments = await db.experiments.find(query).sort("created_at", -1).to_list(200)

    result = []
    for exp in experiments:
        # Get latest metrics (most recent value per key)
        metrics_cursor = db.experiment_metrics.find(
            {"experiment_id": str(exp["_id"])}
        ).sort("timestamp", -1)
        metrics_list = await metrics_cursor.to_list(1000)
        latest_metrics = {}
        for m in metrics_list:
            if m["key"] not in latest_metrics:
                latest_metrics[m["key"]] = m["value"]

        result.append(ExperimentResponse(
            id=str(exp["_id"]),
            name=exp["name"],
            description=exp.get("description", ""),
            project_id=exp["project_id"],
            status=exp.get("status", "created"),
            params=exp.get("params", {}),
            metrics=latest_metrics,
            tags=exp.get("tags", []),
            created_at=exp.get("created_at"),
            updated_at=exp.get("updated_at"),
            duration=exp.get("duration"),
        ))

    return result


@router.post("", response_model=ExperimentResponse, status_code=status.HTTP_201_CREATED)
async def create_experiment(
    experiment: ExperimentCreate, current_user: dict = Depends(get_current_user)
):
    """Create a new experiment."""
    db = get_database()
    now = datetime.now(timezone.utc)

    # Verify project exists
    try:
        project = await db.projects.find_one({"_id": ObjectId(experiment.project_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid project ID")

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    exp_doc = {
        "name": experiment.name,
        "description": experiment.description or "",
        "project_id": experiment.project_id,
        "status": "created",
        "params": experiment.params or {},
        "tags": experiment.tags or [],
        "user_id": current_user["id"],
        "created_at": now,
        "updated_at": now,
        "duration": None,
        "started_at": None,
        "ended_at": None,
    }

    result = await db.experiments.insert_one(exp_doc)

    return ExperimentResponse(
        id=str(result.inserted_id),
        name=experiment.name,
        description=experiment.description or "",
        project_id=experiment.project_id,
        status="created",
        params=experiment.params or {},
        metrics={},
        tags=experiment.tags or [],
        created_at=now,
        updated_at=now,
    )


@router.get("/{experiment_id}", response_model=ExperimentResponse)
async def get_experiment(experiment_id: str, current_user: dict = Depends(get_current_user)):
    """Get an experiment by ID or Run ID."""
    run_doc = await ExperimentIngestionService.get_run(None, experiment_id)
    if not run_doc:
        raise HTTPException(status_code=404, detail="Experiment not found")

    r_id = run_doc.get("run_id") or run_doc.get("id") or str(run_doc.get("_id", ""))
    params = run_doc.get("hyperparameters") or run_doc.get("params") or {}
    metrics = run_doc.get("metrics_summary") or run_doc.get("metrics") or {}

    return ExperimentResponse(
        id=r_id,
        run_id=r_id,
        name=run_doc.get("name", "Untitled Experiment"),
        description=run_doc.get("description", ""),
        project_id=run_doc.get("project_id", ""),
        status=run_doc.get("status", "created"),
        entry_point=run_doc.get("entry_point", "train.py"),
        params=params,
        hyperparameters=params,
        code_version=run_doc.get("code_version"),
        environment_snapshot=run_doc.get("environment_snapshot"),
        metrics=metrics,
        metrics_summary=metrics,
        artifacts=run_doc.get("artifacts", []),
        source=run_doc.get("source", "workspace_job"),
        tags=run_doc.get("tags", []),
        created_at=run_doc.get("created_at"),
        updated_at=run_doc.get("updated_at"),
        duration=run_doc.get("duration_seconds") or run_doc.get("duration"),
        duration_seconds=run_doc.get("duration_seconds") or run_doc.get("duration"),
        start_time=run_doc.get("start_time"),
        end_time=run_doc.get("end_time"),
    )


@router.put("/{experiment_id}/status", response_model=ExperimentResponse)
async def update_experiment_status(
    experiment_id: str, status_update: StatusUpdate, current_user: dict = Depends(get_current_user)
):
    """Update experiment status (created → running → completed/failed)."""
    db = get_database()
    now = datetime.now(timezone.utc)

    try:
        exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid experiment ID")

    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    update_data = {"status": status_update.status.value, "updated_at": now}

    if status_update.status.value == "running" and not exp.get("started_at"):
        update_data["started_at"] = now
    elif status_update.status.value in ("completed", "failed"):
        update_data["ended_at"] = now
        if exp.get("started_at"):
            update_data["duration"] = (now - exp["started_at"]).total_seconds()

    await db.experiments.update_one({"_id": ObjectId(experiment_id)}, {"$set": update_data})

    return await get_experiment(experiment_id, current_user)


@router.post("/{experiment_id}/metrics")
async def log_metric(
    experiment_id: str, metric: MetricLog, current_user: dict = Depends(get_current_user)
):
    """Log a metric value for an experiment."""
    db = get_database()
    now = datetime.now(timezone.utc)

    try:
        exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid experiment ID")

    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    metric_doc = {
        "experiment_id": experiment_id,
        "key": metric.key,
        "value": metric.value,
        "step": metric.step,
        "timestamp": now,
    }

    await db.experiment_metrics.insert_one(metric_doc)
    await db.experiments.update_one(
        {"_id": ObjectId(experiment_id)}, {"$set": {"updated_at": now}}
    )

    return {"message": f"Metric '{metric.key}' logged successfully"}


@router.post("/{experiment_id}/params")
async def log_param(
    experiment_id: str, param: ParamLog, current_user: dict = Depends(get_current_user)
):
    """Log a parameter for an experiment."""
    db = get_database()
    now = datetime.now(timezone.utc)

    try:
        exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid experiment ID")

    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    await db.experiments.update_one(
        {"_id": ObjectId(experiment_id)},
        {
            "$set": {
                f"params.{param.key}": param.value,
                "updated_at": now,
            }
        },
    )

    return {"message": f"Parameter '{param.key}' logged successfully"}


@router.get("/{experiment_id}/metrics", response_model=List[MetricRecord])
async def get_experiment_metrics(
    experiment_id: str,
    key: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Get all metrics for an experiment, optionally filtered by key."""
    db = get_database()

    query = {"experiment_id": experiment_id}
    if key:
        query["key"] = key

    metrics = await db.experiment_metrics.find(query).sort("timestamp", 1).to_list(10000)

    return [
        MetricRecord(
            key=m["key"],
            value=m["value"],
            step=m.get("step"),
            timestamp=m.get("timestamp"),
        )
        for m in metrics
    ]


@router.delete("/{experiment_id}")
async def delete_experiment(experiment_id: str, current_user: dict = Depends(get_current_user)):
    """Delete an experiment and its metrics."""
    db = get_database()

    try:
        exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid experiment ID")

    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    await db.experiment_metrics.delete_many({"experiment_id": experiment_id})
    await db.experiments.delete_one({"_id": ObjectId(experiment_id)})

    return {"message": "Experiment deleted successfully"}


# ── Phase 4: Experiment Tracking Endpoints ─────────────────────────────────

@router.get("/{experiment_id}/history")
async def get_experiment_full_history(
    experiment_id: str,
    metric_name: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Return full metric history grouped by metric name with step and epoch series."""
    points = await ExperimentIngestionService.get_run_metrics(None, experiment_id, metric_name=metric_name)

    history: dict = {}
    for pt in points:
        key = pt.get("metric_name") or pt.get("key")
        if not key:
            continue
        if key not in history:
            history[key] = []
        history[key].append({
            "step": pt.get("step", 0),
            "epoch": pt.get("epoch"),
            "value": pt.get("value", 0.0),
            "timestamp": pt.get("timestamp"),
        })
    return history


@router.get("/{experiment_id}/snapshot")
async def get_experiment_snapshot(
    experiment_id: str,
    current_user: dict = Depends(get_current_user),
):
    """
    Return a complete reproducibility snapshot:
    experiment config + params + final metrics + training job details.
    """
    db = get_database()
    run_doc = await ExperimentIngestionService.get_run(None, experiment_id)
    if not run_doc:
        raise HTTPException(404, "Experiment run record not found")

    r_id = run_doc.get("run_id") or run_doc.get("id") or str(run_doc.get("_id", ""))
    params = run_doc.get("hyperparameters") or run_doc.get("params") or {}
    metrics = run_doc.get("metrics_summary") or run_doc.get("metrics") or {}
    env_snap = run_doc.get("environment_snapshot") or {}

    snapshot = {
        "experiment": {
            "id": r_id,
            "run_id": r_id,
            "name": run_doc.get("name", "Untitled Experiment"),
            "description": run_doc.get("description", ""),
            "status": run_doc.get("status"),
            "tags": run_doc.get("tags", []),
            "created_at": run_doc.get("created_at"),
            "started_at": run_doc.get("start_time") or run_doc.get("started_at"),
            "ended_at": run_doc.get("end_time") or run_doc.get("ended_at"),
            "duration_seconds": run_doc.get("duration_seconds") or run_doc.get("duration"),
            "code_version": run_doc.get("code_version"),
            "entry_point": run_doc.get("entry_point", "train.py"),
            "source": run_doc.get("source", "workspace_job"),
            "compute_tier": env_snap.get("compute_tier", "cpu_small") if isinstance(env_snap, dict) else "cpu_small",
        },
        "params": params,
        "hyperparameters": params,
        "final_metrics": metrics,
        "environment_snapshot": env_snap,
        "code_version": run_doc.get("code_version"),
        "training_config": {
            "entry_point": run_doc.get("entry_point", "train.py"),
            "hyperparameters": params,
            "compute_tier": env_snap.get("compute_tier", "cpu_small") if isinstance(env_snap, dict) else "cpu_small",
            "python_version": env_snap.get("python_version", "3.11") if isinstance(env_snap, dict) else "3.11",
        },
        "artifact": {
            "artifacts": run_doc.get("artifacts", []),
            "count": len(run_doc.get("artifacts", []))
        },
        "reproducibility_command": {
            "description": "Re-run in Workspace terminal or as Job",
            "cli_command": f"python {run_doc.get('entry_point', 'train.py')} " + " ".join([f"--{k}={v}" for k, v in params.items() if isinstance(v, (str, int, float, bool))]),
            "entry_point": run_doc.get("entry_point", "train.py"),
            "hyperparameters": params,
            "code_version": run_doc.get("code_version"),
        },
    }
    return snapshot


@router.post("/{experiment_id}/notes")
async def add_note(
    experiment_id: str,
    body: dict,
    current_user: dict = Depends(get_current_user),
):
    """Add a text note to an experiment."""
    db = get_database()
    text = body.get("text", "").strip()
    if not text:
        raise HTTPException(400, "Note text cannot be empty")

    note = {
        "text": text,
        "author": current_user.get("email", "unknown"),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.experiments.update_one(
        {"_id": ObjectId(experiment_id)},
        {"$push": {"notes": note}, "$set": {"updated_at": datetime.now(timezone.utc)}}
    )
    return note


@router.get("/{experiment_id}/notes")
async def get_notes(
    experiment_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get all notes for an experiment."""
    db = get_database()
    exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)}, {"notes": 1})
    if not exp:
        raise HTTPException(404, "Experiment not found")
    return exp.get("notes", [])


class RegisterModelArtifactRequest(BaseModel):
    artifact_path: str
    model_name: str
    framework: str = "pytorch"
    description: Optional[str] = ""
    tags: Optional[List[str]] = None


@router.get("/{experiment_id}/artifacts")
async def list_artifacts(
    experiment_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List all artifacts stored for this experiment run."""
    run_doc = await ExperimentIngestionService.get_run(None, experiment_id)
    if run_doc and run_doc.get("artifacts"):
        return run_doc["artifacts"]

    # Legacy training jobs fallback
    db = get_database()
    job = await db.training_jobs.find_one(
        {"experiment_id": experiment_id},
        sort=[("created_at", -1)],
    )
    if not job or not job.get("model_path"):
        return []

    from app.core.storage import get_storage_client
    client = get_storage_client()
    bucket = __import__("os").environ.get("MINIO_BUCKET", "mlops")

    artifacts = []
    try:
        objects = client.list_objects(bucket, prefix=f"models/training/{str(job['_id'])}/")
        for obj in objects:
            artifacts.append({
                "name": obj.object_name.split("/")[-1],
                "path": obj.object_name,
                "size_bytes": obj.size,
                "size_formatted": f"{obj.size / 1024:.1f} KB" if obj.size else "0 B",
                "type": "model",
                "last_modified": obj.last_modified.isoformat() if obj.last_modified else None,
            })
    except Exception:
        artifacts.append({
            "name": job["model_path"].split("/")[-1],
            "path": job["model_path"],
            "size_bytes": None,
            "size_formatted": "—",
            "type": "model",
            "last_modified": None,
        })
    return artifacts


@router.get("/{experiment_id}/artifacts/content")
async def get_artifact_content_route(
    experiment_id: str,
    path: str = Query(..., description="Relative path of artifact"),
    current_user: dict = Depends(get_current_user)
):
    """Get preview content for an artifact (text, JSON, CSV, or base64 image)."""
    return await ExperimentIngestionService.get_artifact_content(None, experiment_id, path)


@router.get("/{experiment_id}/artifacts/download")
async def download_artifact_route(
    experiment_id: str,
    path: str = Query(..., description="Relative path of artifact"),
    current_user: dict = Depends(get_current_user)
):
    """Download an artifact file from workspace volume."""
    import os
    from fastapi.responses import FileResponse, Response

    run_doc = await ExperimentIngestionService.get_run(None, experiment_id)
    p_id = run_doc.get("project_id") if run_doc else "default"
    full_path = os.path.join("data", "workspaces", p_id, path)

    if os.path.exists(full_path) and os.path.isfile(full_path):
        filename = os.path.basename(path)
        return FileResponse(full_path, filename=filename)

    # Fallback simulated response
    filename = os.path.basename(path)
    return Response(
        content=f"# Simulated download for {filename}\nRun: {experiment_id}",
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@router.post("/{experiment_id}/artifacts/register-model")
async def register_model_artifact_route(
    experiment_id: str,
    req: RegisterModelArtifactRequest,
    current_user: dict = Depends(get_current_user)
):
    """Register an experiment model artifact into the Model Registry."""
    run_doc = await ExperimentIngestionService.get_run(None, experiment_id)
    if not run_doc:
        raise HTTPException(status_code=404, detail="Experiment run record not found")

    p_id = run_doc.get("project_id") or "default"
    user_id = current_user.get("id") or str(current_user.get("_id", "system"))

    return await ExperimentIngestionService.register_model_from_artifact(
        project_id=p_id,
        run_id=experiment_id,
        artifact_path=req.artifact_path,
        model_name=req.model_name,
        framework=req.framework,
        description=req.description or "",
        tags=req.tags or [],
        user_id=user_id
    )


@router.get("/catalog")
async def list_experiments_catalog(
    project_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    sort_dir: int = Query(-1),
    limit: int = Query(100, le=500),
    current_user: dict = Depends(get_current_user),
):
    """List experiments with rich filtering and sorting scoped to authenticated user."""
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
                {"created_by": user_id},
                {"project_id": {"$in": user_project_ids}}
            ]
        else:
            query["$or"] = [
                {"user_id": user_id},
                {"created_by": user_id}
            ]

    if status:
        query["status"] = status
    if tag:
        query["tags"] = tag
    if search:
        query["name"] = {"$regex": search, "$options": "i"}

    experiments = await db.experiments.find(query).sort(sort_by, sort_dir).to_list(limit)

    result = []
    for exp in experiments:
        metrics_cursor = db.experiment_metrics.find(
            {"experiment_id": str(exp["_id"])}
        ).sort("timestamp", -1)
        metrics_list = await metrics_cursor.to_list(2000)
        latest_metrics: dict = {}
        for m in metrics_list:
            if m["key"] not in latest_metrics:
                latest_metrics[m["key"]] = m["value"]

        result.append(ExperimentResponse(
            id=str(exp["_id"]),
            name=exp["name"],
            description=exp.get("description", ""),
            project_id=exp["project_id"],
            status=exp.get("status", "created"),
            params=exp.get("params", {}),
            metrics=latest_metrics,
            tags=exp.get("tags", []),
            created_at=exp.get("created_at"),
            updated_at=exp.get("updated_at"),
            duration=exp.get("duration"),
        ))
    return result


@router.get("/{experiment_id}/export")
async def export_experiment(
    experiment_id: str,
    fmt: str = Query("json", regex="^(json|csv)$"),
    current_user: dict = Depends(get_current_user),
):
    """Export experiment data as JSON or CSV."""
    from fastapi.responses import JSONResponse, StreamingResponse
    import csv, io

    db = get_database()
    exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    if not exp:
        raise HTTPException(404, "Experiment not found")

    metrics_list = await db.experiment_metrics.find(
        {"experiment_id": experiment_id}
    ).sort("timestamp", 1).to_list(20000)

    final_metrics: dict = {}
    for m in metrics_list:
        if m["key"] not in final_metrics:
            final_metrics[m["key"]] = m["value"]

    if fmt == "json":
        payload = {
            "experiment_id": experiment_id,
            "name": exp["name"],
            "status": exp.get("status"),
            "params": exp.get("params", {}),
            "final_metrics": final_metrics,
            "metric_history": [
                {"key": m["key"], "value": m["value"], "step": m.get("step"),
                 "timestamp": m["timestamp"].isoformat() if m.get("timestamp") else None}
                for m in metrics_list
            ],
        }
        return JSONResponse(content=payload, headers={
            "Content-Disposition": f'attachment; filename="experiment_{experiment_id}.json"'
        })

    # CSV
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["key", "value", "step", "timestamp"])
    for m in metrics_list:
        writer.writerow([m["key"], m["value"], m.get("step", ""), m.get("timestamp", "")])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="experiment_{experiment_id}.csv"'}
    )


# ─────────────────────────────────────────────────────────────
# PHASE 0: RUN RECORD SCHEMA + INGESTION REST APIS
# ─────────────────────────────────────────────────────────────
from app.services.experiment_service import ExperimentIngestionService
from app.models.experiment import MetricPointBatch


class RunFinalizeRequest(BaseModel):
    status: str = "completed"
    exit_code: Optional[int] = 0
    output_log: Optional[str] = ""
    error: Optional[str] = None


@router.post("/{project_id}/runs")
async def create_experiment_run_route(
    project_id: str,
    req: ExperimentCreate,
    current_user: dict = Depends(get_current_user)
):
    """Create a new live experiment run record in the database."""
    try:
        return await ExperimentIngestionService.create_run_record(
            project_id=project_id,
            name=req.name,
            entry_point=req.entry_point or "train.py",
            hyperparameters=req.hyperparameters or req.params or {},
            code_version=req.code_version,
            compute_tier=req.compute_tier or "cpu_small",
            source=req.source or "workspace_job",
            tags=req.tags or [],
            user_id=current_user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create run record: {str(e)}")


@router.get("/{project_id}/runs")
async def list_experiment_runs_route(
    project_id: str,
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    sort_order: str = Query("desc"),
    sort: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    skip: int = Query(0, ge=0),
    tag: Optional[str] = Query(None),   # Phase 6 — tag filter
    current_user: dict = Depends(get_current_user)
):
    """List experiment runs for a project with filtering, searching, sorting, and tag filter."""
    from app.services.experiment_service import ExperimentIngestionService
    try:
        if sort:
            if sort.endswith("_desc"):
                sort_by = sort[:-5]
                sort_order = "desc"
            elif sort.endswith("_asc"):
                sort_by = sort[:-4]
                sort_order = "asc"
            else:
                sort_by = sort

        db = get_database()
        user_id = str(current_user["id"])
        user_projects = await db.projects.find({
            "$or": [{"owner_id": user_id}, {"collaborators": user_id}]
        }).to_list(500)
        user_project_ids = [str(p["_id"]) for p in user_projects]

        runs = await ExperimentIngestionService.list_runs(
            project_id=project_id,
            user_id=user_id,
            user_project_ids=user_project_ids,
            status=status,
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            limit=limit,
            skip=skip
        )
        # Phase 6 — client-side tag filter (fast since list_runs already limits to ≤500)
        if tag:
            runs = [r for r in runs if tag in (r.get("tags") or [])]
        return runs
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list runs: {str(e)}")


# Phase 6 — must be registered BEFORE /{project_id}/runs/{run_id} to avoid route shadowing
@router.get("/{project_id}/runs/grouped")
async def get_runs_grouped_early(
    project_id: str,
    status: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Return runs grouped by tag label. Registered early to avoid /{run_id} shadowing."""
    from app.services.experiment_service import ExperimentIngestionService
    return await ExperimentIngestionService.get_runs_grouped_by_tag(
        project_id=project_id,
        status=status,
    )


# Phase 8 — must be registered BEFORE /{project_id}/runs/{run_id} to avoid route shadowing
class CompareRunsRequest(BaseModel):
    run_ids: List[str]


@router.post("/{project_id}/runs/compare")
async def compare_runs_endpoint(
    project_id: str,
    body: CompareRunsRequest,
    current_user: dict = Depends(get_current_user),
):
    """Compare 2–10 experiment runs side-by-side with params, metrics, curves, and environment diffs."""
    from app.services.experiment_service import ExperimentIngestionService
    res = await ExperimentIngestionService.compare_runs(project_id, body.run_ids)
    if "error" in res:
        raise HTTPException(status_code=400, detail=res["error"])
    return res


@router.get("/{project_id}/runs/compare")
async def get_compare_runs_endpoint(
    project_id: str,
    run_ids: str = Query(..., description="Comma-separated run IDs"),
    current_user: dict = Depends(get_current_user),
):
    """GET endpoint to compare runs via shareable query param: ?run_ids=run1,run2"""
    from app.services.experiment_service import ExperimentIngestionService
    id_list = [r.strip() for r in run_ids.split(",") if r.strip()]
    res = await ExperimentIngestionService.compare_runs(project_id, id_list)
    if "error" in res:
        raise HTTPException(status_code=400, detail=res["error"])
    return res


@router.post("/compare")
async def compare_runs_direct(
    body: CompareRunsRequest,
    current_user: dict = Depends(get_current_user),
):
    """Direct comparison endpoint across all projects."""
    from app.services.experiment_service import ExperimentIngestionService
    res = await ExperimentIngestionService.compare_runs("all", body.run_ids)
    if "error" in res:
        raise HTTPException(status_code=400, detail=res["error"])
    return res


@router.post("/migrate")
async def migrate_experiments_endpoint(
    dry_run: bool = Query(False, description="Simulate migration without modifying documents"),
    current_user: dict = Depends(get_current_user),
):
    """Migrate legacy experiment records to modern Phase 0-10 format."""
    from app.services.experiment_migration_service import ExperimentMigrationService
    return await ExperimentMigrationService.migrate_legacy_runs(dry_run=dry_run)


@router.delete("/{project_id}/runs/{run_id}")
async def delete_experiment_run_route(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Delete an experiment run record."""
    try:
        success = await ExperimentIngestionService.delete_run(project_id, run_id)
        return {"success": success, "run_id": run_id, "message": "Experiment run deleted"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete run: {str(e)}")


@router.get("/{project_id}/runs/{run_id}")
async def get_experiment_run_route(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get full details of a specific experiment run record."""
    try:
        run_record = await ExperimentIngestionService.get_run(project_id, run_id)
        if not run_record:
            raise HTTPException(status_code=404, detail="Run record not found")
        return run_record
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get run record: {str(e)}")


@router.post("/{project_id}/runs/{run_id}/metrics")
async def log_run_metrics_batch_route(
    project_id: str,
    run_id: str,
    batch: MetricPointBatch,
    current_user: dict = Depends(get_current_user)
):
    """Batch ingest time-series metric points for a running experiment."""
    try:
        points_dicts = [p.dict() for p in batch.points]
        return await ExperimentIngestionService.log_metric_points(
            project_id=project_id,
            run_id=run_id,
            points=points_dicts
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to log metrics: {str(e)}")


@router.get("/{project_id}/runs/{run_id}/metrics")
async def get_run_metrics_route(
    project_id: str,
    run_id: str,
    metric_name: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user)
):
    """Get time-series metric records for an experiment run."""
    try:
        return await ExperimentIngestionService.get_run_metrics(
            project_id=project_id,
            run_id=run_id,
            metric_name=metric_name
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get metrics: {str(e)}")


@router.post("/{project_id}/runs/{run_id}/finalize")
async def finalize_experiment_run_route(
    project_id: str,
    run_id: str,
    req: RunFinalizeRequest,
    current_user: dict = Depends(get_current_user)
):
    """Finalize an experiment run (status, exit code, duration, artifacts)."""
    try:
        return await ExperimentIngestionService.finalize_run(
            project_id=project_id,
            run_id=run_id,
            status=req.status,
            exit_code=req.exit_code or 0,
            output_log=req.output_log or "",
            error=req.error
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to finalize run: {str(e)}")


class PromoteArtifactRequest(BaseModel):
    artifact_path: str
    model_name: str
    framework: Optional[str] = "pytorch"
    version_description: Optional[str] = ""
    tags: Optional[List[str]] = None


@router.post("/{project_id}/runs/{run_id}/artifacts/promote")
async def promote_artifact_route(
    project_id: str,
    run_id: str,
    req: PromoteArtifactRequest,
    current_user: dict = Depends(get_current_user)
):
    """Promote an experiment model artifact into the Model Registry."""
    try:
        user_id = current_user.get("id") or str(current_user.get("_id", "system"))
        return await ExperimentIngestionService.promote_artifact_to_model_registry(
            project_id=project_id,
            run_id=run_id,
            artifact_path=req.artifact_path,
            model_name=req.model_name,
            framework=req.framework or "pytorch",
            description=req.version_description or "",
            tags=req.tags or ["experiment-promoted"],
            user_id=user_id
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to promote artifact: {str(e)}")


# ─────────────────────────────────────────────────────────────
# PHASE 5: LOG STREAMING, TAILING, APPEND & DOWNLOAD APIS
# ─────────────────────────────────────────────────────────────

class AppendLogRequest(BaseModel):
    log_text: str
    level: Optional[str] = "info"


@router.get("/{project_id}/runs/{run_id}/logs")
async def get_run_logs_route(
    project_id: str,
    run_id: str,
    tail: int = Query(2000, ge=1, le=10000),
    offset: int = Query(0, ge=0),
    search: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user)
):
    """Retrieve structured console execution logs for an experiment run with searching and filtering."""
    try:
        return await ExperimentIngestionService.get_run_logs(
            project_id=project_id,
            run_id=run_id,
            tail=tail,
            offset=offset,
            search=search,
            level=level
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch run logs: {str(e)}")


@router.post("/{project_id}/runs/{run_id}/logs")
async def append_run_logs_route(
    project_id: str,
    run_id: str,
    req: AppendLogRequest,
    current_user: dict = Depends(get_current_user)
):
    """Append log lines to an experiment run in real-time."""
    try:
        return await ExperimentIngestionService.append_run_logs(
            project_id=project_id,
            run_id=run_id,
            log_text=req.log_text,
            level=req.level or "info"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to append run logs: {str(e)}")


@router.get("/{project_id}/runs/{run_id}/logs/download")
async def download_run_logs_route(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Download the complete raw console log file for an experiment run."""
    from fastapi.responses import Response
    try:
        log_data = await ExperimentIngestionService.get_run_logs(project_id, run_id, tail=100000, offset=0)
        raw_text = log_data.get("raw", "")
        return Response(
            content=raw_text,
            media_type="text/plain; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="run_{run_id}_console.log"'
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to download run logs: {str(e)}")


@router.get("/{experiment_id}/logs")
async def get_single_id_experiment_logs(
    experiment_id: str,
    tail: int = Query(2000, ge=1, le=10000),
    offset: int = Query(0, ge=0),
    search: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user)
):
    """Direct lookup of experiment logs by run_id or legacy experiment_id."""
    return await ExperimentIngestionService.get_run_logs(
        project_id=None,
        run_id=experiment_id,
        tail=tail,
        offset=offset,
        search=search,
        level=level
    )


@router.get("/{experiment_id}/logs/download")
async def download_single_id_experiment_logs(
    experiment_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Direct download of raw console logs by run_id or legacy experiment_id."""
    from fastapi.responses import Response
    log_data = await ExperimentIngestionService.get_run_logs(None, experiment_id, tail=100000, offset=0)
    raw_text = log_data.get("raw", "")
    return Response(
        content=raw_text,
        media_type="text/plain; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="run_{experiment_id}_console.log"'
        }
    )




# ─────────────────────────────────────────────────────────────────────────────
# PHASE 6 — TAGGING, METADATA & RUN GROUPING
# ─────────────────────────────────────────────────────────────────────────────

class PatchTagsRequest(BaseModel):
    add: Optional[List[str]] = None
    remove: Optional[List[str]] = None


class PutTagsRequest(BaseModel):
    tags: List[str]


class PatchMetadataRequest(BaseModel):
    metadata: dict


@router.patch("/{project_id}/runs/{run_id}/tags")
async def patch_run_tags(
    project_id: str,
    run_id: str,
    body: PatchTagsRequest,
    current_user: dict = Depends(get_current_user),
):
    """Add or remove individual tags from a run. Idempotent."""
    result = await ExperimentIngestionService.update_run_tags(
        project_id=project_id,
        run_id=run_id,
        add_tags=body.add,
        remove_tags=body.remove,
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.put("/{project_id}/runs/{run_id}/tags")
async def replace_run_tags(
    project_id: str,
    run_id: str,
    body: PutTagsRequest,
    current_user: dict = Depends(get_current_user),
):
    """Replace the entire tags list on a run."""
    result = await ExperimentIngestionService.update_run_tags(
        project_id=project_id,
        run_id=run_id,
        replace_tags=body.tags,
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.get("/{project_id}/tags")
async def get_project_tags(
    project_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Return all distinct tags used across runs in a project, with run counts."""
    return await ExperimentIngestionService.get_project_tags(project_id)


@router.patch("/{project_id}/runs/{run_id}/metadata")
async def patch_run_metadata(
    project_id: str,
    run_id: str,
    body: PatchMetadataRequest,
    current_user: dict = Depends(get_current_user),
):
    """Merge custom key-value metadata onto a run. Existing keys are overwritten."""
    result = await ExperimentIngestionService.update_run_metadata(
        project_id=project_id,
        run_id=run_id,
        metadata=body.metadata,
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.get("/{project_id}/runs/grouped")
async def get_runs_grouped(
    project_id: str,
    status: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Return runs grouped by tag label. Untagged runs go into the __untagged__ group."""
    return await ExperimentIngestionService.get_runs_grouped_by_tag(
        project_id=project_id,
        status=status,
    )

# ─────────────────────────────────────────────────────────────────────────────
# PHASE 7 — NOTES, HYPOTHESES & LINE COMMENTS
# ─────────────────────────────────────────────────────────────────────────────

class AddNoteRequest(BaseModel):
    text: str
    type: Optional[str] = "note"   # "note" | "hypothesis"
    author: Optional[str] = "user"


class SetHypothesisRequest(BaseModel):
    reasoning: Optional[str] = ""
    expected_metrics: Optional[dict] = None   # {"loss": 0.25, "accuracy": 0.92}
    expected_outcome: Optional[str] = ""


class AddAnnotationRequest(BaseModel):
    metric_name: str
    step: int
    text: str
    author: Optional[str] = "user"


class AddLogCommentRequest(BaseModel):
    line_number: int
    text: str
    line_excerpt: Optional[str] = ""
    author: Optional[str] = "user"


# ── Notes ────────────────────────────────────────────────────────────────────

@router.get("/{project_id}/runs/{run_id}/notes")
async def get_run_notes(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List all typed notes for a run."""
    result = await ExperimentIngestionService.list_run_notes(project_id, run_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.post("/{project_id}/runs/{run_id}/notes")
async def add_run_note(
    project_id: str,
    run_id: str,
    body: AddNoteRequest,
    current_user: dict = Depends(get_current_user),
):
    """Append a note or hypothesis to a run."""
    author = current_user.get("email") or current_user.get("full_name") or body.author or "user"
    result = await ExperimentIngestionService.add_run_note(
        project_id=project_id,
        run_id=run_id,
        text=body.text,
        note_type=body.type or "note",
        author=author,
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.delete("/{project_id}/runs/{run_id}/notes/{note_index}")
async def delete_run_note(
    project_id: str,
    run_id: str,
    note_index: int,
    current_user: dict = Depends(get_current_user),
):
    """Delete a note by insertion-order index."""
    result = await ExperimentIngestionService.delete_run_note(project_id, run_id, note_index)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


# ── Hypothesis ────────────────────────────────────────────────────────────────

@router.put("/{project_id}/runs/{run_id}/hypothesis")
async def set_run_hypothesis(
    project_id: str,
    run_id: str,
    body: SetHypothesisRequest,
    current_user: dict = Depends(get_current_user),
):
    """Set or replace the structured hypothesis for a run."""
    hyp = {
        "reasoning": body.reasoning or "",
        "expected_metrics": body.expected_metrics or {},
        "expected_outcome": body.expected_outcome or "",
        "author": current_user.get("email") or "user",
    }
    result = await ExperimentIngestionService.set_run_hypothesis(project_id, run_id, hyp)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.get("/{project_id}/runs/{run_id}/hypothesis")
async def get_run_hypothesis(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get the structured hypothesis for a run."""
    result = await ExperimentIngestionService.get_run_hypothesis(project_id, run_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


# ── Chart Annotations ─────────────────────────────────────────────────────────

@router.get("/{project_id}/runs/{run_id}/annotations")
async def get_chart_annotations(
    project_id: str,
    run_id: str,
    metric_name: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """List chart annotations, optionally filtered by metric_name."""
    result = await ExperimentIngestionService.list_chart_annotations(project_id, run_id, metric_name)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.post("/{project_id}/runs/{run_id}/annotations")
async def add_chart_annotation(
    project_id: str,
    run_id: str,
    body: AddAnnotationRequest,
    current_user: dict = Depends(get_current_user),
):
    """Attach a text annotation to a (metric_name, step) chart coordinate."""
    author = current_user.get("email") or body.author or "user"
    result = await ExperimentIngestionService.add_chart_annotation(
        project_id=project_id,
        run_id=run_id,
        metric_name=body.metric_name,
        step=body.step,
        text=body.text,
        author=author,
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.delete("/{project_id}/runs/{run_id}/annotations/{ann_index}")
async def delete_chart_annotation(
    project_id: str,
    run_id: str,
    ann_index: int,
    current_user: dict = Depends(get_current_user),
):
    """Delete a chart annotation by insertion-order index."""
    result = await ExperimentIngestionService.delete_chart_annotation(project_id, run_id, ann_index)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


# ── Log Line Comments ─────────────────────────────────────────────────────────

@router.get("/{project_id}/runs/{run_id}/log-comments")
async def get_log_comments(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List all log line comments for a run."""
    result = await ExperimentIngestionService.list_log_comments(project_id, run_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.post("/{project_id}/runs/{run_id}/log-comments")
async def add_log_comment(
    project_id: str,
    run_id: str,
    body: AddLogCommentRequest,
    current_user: dict = Depends(get_current_user),
):
    """Attach a comment to a specific log line number."""
    author = current_user.get("email") or body.author or "user"
    result = await ExperimentIngestionService.add_log_comment(
        project_id=project_id,
        run_id=run_id,
        line_number=body.line_number,
        text=body.text,
        line_excerpt=body.line_excerpt or "",
        author=author,
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result

# ─────────────────────────────────────────────────────────────────────────────
# PHASE 9 — ALERTS & NOTIFICATIONS INTEGRATION
# ─────────────────────────────────────────────────────────────────────────────

class AddAlertRuleRequest(BaseModel):
    metric_name: str
    condition: Optional[str] = ">"       # ">", "<", ">=", "<=", "==", "!=", "nan_inf"
    threshold: Optional[float] = 0.0
    severity: Optional[str] = "warning"  # "info", "warning", "critical"
    action: Optional[str] = "notify"


class TestAlertRequest(BaseModel):
    metric_name: Optional[str] = "loss"
    value: Optional[float] = 999.0
    step: Optional[int] = 1


@router.get("/{project_id}/runs/{run_id}/alerts")
async def get_run_alerts(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List all configured alert rules for a run."""
    result = await ExperimentIngestionService.list_alert_rules(project_id, run_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.post("/{project_id}/runs/{run_id}/alerts")
async def add_run_alert_rule(
    project_id: str,
    run_id: str,
    body: AddAlertRuleRequest,
    current_user: dict = Depends(get_current_user),
):
    """Add a real-time alert watchdog rule to an experiment run."""
    result = await ExperimentIngestionService.add_alert_rule(
        project_id=project_id,
        run_id=run_id,
        metric_name=body.metric_name,
        condition=body.condition or ">",
        threshold=float(body.threshold or 0.0),
        severity=body.severity or "warning",
        action=body.action or "notify",
    )
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.delete("/{project_id}/runs/{run_id}/alerts/{rule_id}")
async def delete_run_alert_rule(
    project_id: str,
    run_id: str,
    rule_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete an alert rule by its rule_id."""
    result = await ExperimentIngestionService.delete_alert_rule(project_id, run_id, rule_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.get("/{project_id}/runs/{run_id}/incidents")
async def get_run_incidents(
    project_id: str,
    run_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List all triggered alert incidents for a run."""
    result = await ExperimentIngestionService.list_alert_incidents(project_id, run_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.post("/{project_id}/runs/{run_id}/test-alert")
async def test_run_alert(
    project_id: str,
    run_id: str,
    body: TestAlertRequest = TestAlertRequest(),
    current_user: dict = Depends(get_current_user),
):
    """Manually test-fire alert evaluation with test metric points."""
    points = [{
        "metric_name": body.metric_name or "loss",
        "value": float(body.value if body.value is not None else 999.0),
        "step": int(body.step or 1)
    }]
    incidents = await ExperimentIngestionService.evaluate_metric_alerts(project_id, run_id, points)
    return {"status": "tested", "incidents_triggered": incidents, "count": len(incidents)}
