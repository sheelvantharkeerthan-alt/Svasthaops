from fastapi import APIRouter, HTTPException, Depends, Query, status, Body
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
from bson import ObjectId
from app.core.database import get_database, save_db_state
from app.core.security import get_current_user
from app.models.model import (
    ModelCreate, ModelResponse, ModelVersionCreate, ModelVersionResponse, StageUpdate
)

router = APIRouter(prefix="/models", tags=["Model Registry"])

# ── Stage transition rules ─────────────────────────────────────────────────
VALID_STAGE_TRANSITIONS = {
    "none":       {"staging", "production", "archived"},
    "staging":    {"production", "none", "archived"},
    "production": {"staging", "archived"},
    "archived":   {"none"},
}

STAGES_ORDER = {"none": 0, "staging": 1, "production": 2, "archived": -1}


def _version_resp(v: dict) -> ModelVersionResponse:
    return ModelVersionResponse(
        id=str(v["_id"]),
        model_id=v["model_id"],
        version=v["version"],
        description=v.get("description", ""),
        stage=v.get("stage", "none"),
        metrics=v.get("metrics", {}),
        experiment_id=v.get("experiment_id"),
        file_path=v.get("file_path"),
        file_size=v.get("file_size"),
        created_at=v.get("created_at"),
        tags=v.get("tags", []),
        run_id=v.get("run_id"),
    )


# ── List models ────────────────────────────────────────────────────────────

@router.get("", response_model=List[ModelResponse])
async def list_models(
    project_id: Optional[str] = Query(None),
    framework: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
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
                {"owner_id": user_id},
                {"user_id": user_id},
                {"project_id": {"$in": user_project_ids}}
            ]
        else:
            query["$or"] = [
                {"owner_id": user_id},
                {"user_id": user_id}
            ]

    if framework:
        query["framework"] = framework
    if search:
        query["name"] = {"$regex": search, "$options": "i"}

    models = await db.models.find(query).sort("created_at", -1).to_list(200)
    result = []
    for model in models:
        mid = str(model["_id"])
        version_count = await db.model_versions.count_documents({"model_id": mid})
        latest = await db.model_versions.find_one({"model_id": mid}, sort=[("created_at", -1)])
        prod   = await db.model_versions.find_one({"model_id": mid, "stage": "production"})
        staging = await db.model_versions.find_one({"model_id": mid, "stage": "staging"})
        result.append(ModelResponse(
            id=mid,
            name=model["name"],
            description=model.get("description", ""),
            framework=model.get("framework", "custom"),
            project_id=model.get("project_id"),
            orphaned=bool(model.get("orphaned", False)),
            source_project_name=model.get("source_project_name"),
            created_at=model.get("created_at"),
            latest_version=latest["version"] if latest else None,
            version_count=version_count,
            production_version=prod["version"] if prod else None,
            staging_version=staging["version"] if staging else None,
            tags=model.get("tags", []),
        ))
    return result


# ── Register model ─────────────────────────────────────────────────────────

@router.post("", response_model=ModelResponse, status_code=status.HTTP_201_CREATED)
async def register_model(model: ModelCreate, current_user: dict = Depends(get_current_user)):
    db = get_database()
    now = datetime.now(timezone.utc)

    try:
        project = await db.projects.find_one({"_id": ObjectId(model.project_id)})
    except Exception:
        raise HTTPException(400, "Invalid project ID")
    if not project:
        raise HTTPException(404, "Project not found")

    existing = await db.models.find_one({"name": model.name})
    if existing:
        versions = await db.model_versions.find({"model_id": str(existing["_id"])}).sort("created_at", -1).to_list(100)
        latest = versions[0]["version"] if versions else None
        prod = next((v for v in versions if v.get("stage") == "production"), None)
        staging = next((v for v in versions if v.get("stage") == "staging"), None)
        return ModelResponse(
            id=str(existing["_id"]),
            name=existing["name"],
            description=existing.get("description", ""),
            framework=existing.get("framework", "custom"),
            project_id=existing.get("project_id"),
            orphaned=bool(existing.get("orphaned", False)),
            source_project_name=existing.get("source_project_name"),
            created_at=existing.get("created_at"),
            latest_version=latest,
            version_count=len(versions),
            production_version=prod["version"] if prod else None,
            staging_version=staging["version"] if staging else None,
            tags=existing.get("tags", []),
        )

    doc = {
        "name": model.name,
        "description": model.description or "",
        "framework": model.framework.value,
        "project_id": model.project_id,
        "tags": getattr(model, "tags", []) or [],
        "owner_id": current_user["id"],
        "user_id": current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    result = await db.models.insert_one(doc)
    mid = str(result.inserted_id)

    await _log_activity(db, mid, None, "model_created", f"Model '{model.name}' registered", current_user)
    try:
        await save_db_state()
    except Exception:
        pass

    return ModelResponse(
        id=mid, name=model.name,
        description=model.description or "",
        framework=model.framework.value,
        project_id=model.project_id,
        created_at=now, latest_version=None, version_count=0,
    )


# ── Get model (full detail) ────────────────────────────────────────────────

@router.get("/{model_id}", response_model=ModelResponse)
async def get_model(model_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    try:
        model = await db.models.find_one({"_id": ObjectId(model_id)})
    except Exception:
        raise HTTPException(400, "Invalid model ID")
    if not model:
        raise HTTPException(404, "Model not found")

    versions = await db.model_versions.find({"model_id": model_id}).sort("created_at", -1).to_list(100)
    version_list = [
        {
            "id": str(v["_id"]),
            "model_id": model_id,
            "version": v["version"],
            "description": v.get("description", ""),
            "stage": v.get("stage", "none"),
            "metrics": v.get("metrics", {}),
            "experiment_id": v.get("experiment_id"),
            "file_path": v.get("file_path"),
            "file_size": v.get("file_size"),
            "created_at": v.get("created_at"),
            "tags": v.get("tags", []),
            "run_id": v.get("run_id"),
        }
        for v in versions
    ]
    latest = versions[0]["version"] if versions else None
    prod_v = next((v for v in versions if v.get("stage") == "production"), None)
    stg_v  = next((v for v in versions if v.get("stage") == "staging"), None)

    return ModelResponse(
        id=str(model["_id"]), name=model["name"],
        description=model.get("description", ""),
        framework=model.get("framework", "custom"),
        project_id=model["project_id"],
        created_at=model.get("created_at"),
        latest_version=latest, version_count=len(versions),
        versions=version_list,
        production_version=prod_v["version"] if prod_v else None,
        staging_version=stg_v["version"] if stg_v else None,
        tags=model.get("tags", []),
    )


# ── Create version ────────────────────────────────────────────────────────

@router.post("/{model_id}/versions", response_model=ModelVersionResponse, status_code=201)
async def create_model_version(
    model_id: str, version: ModelVersionCreate, current_user: dict = Depends(get_current_user)
):
    db = get_database()
    now = datetime.now(timezone.utc)

    try:
        model = await db.models.find_one({"_id": ObjectId(model_id)})
    except Exception:
        raise HTTPException(400, "Invalid model ID")
    if not model:
        raise HTTPException(404, "Model not found")

    existing = await db.model_versions.find_one({"model_id": model_id, "version": version.version})
    if existing:
        raise HTTPException(400, "Version already exists")

    # Auto-link metrics from experiment
    metrics = version.metrics or {}
    if version.experiment_id and not metrics:
        exp_metrics = await db.experiment_metrics.find(
            {"experiment_id": version.experiment_id}
        ).sort("timestamp", -1).to_list(500)
        for m in exp_metrics:
            if m["key"] not in metrics:
                metrics[m["key"]] = m["value"]

    doc = {
        "model_id": model_id,
        "version": version.version,
        "description": version.description or "",
        "stage": "none",
        "metrics": metrics,
        "experiment_id": version.experiment_id,
        "file_path": version.file_path,
        "file_size": None,
        "tags": getattr(version, "tags", []) or [],
        "run_id": getattr(version, "run_id", None),
        "user_id": current_user["id"],
        "created_at": now,
        "updated_at": now,
        "stage_history": [],
    }
    result = await db.model_versions.insert_one(doc)
    vid = str(result.inserted_id)

    await db.models.update_one({"_id": ObjectId(model_id)}, {"$set": {"updated_at": now}})
    await _log_activity(db, model_id, vid, "version_created",
        f"Version {version.version} created", current_user)

    try:
        await save_db_state()
    except Exception:
        pass

    updated = await db.model_versions.find_one({"_id": ObjectId(vid)})
    return _version_resp(updated)


# ── Stage promotion / rollback ────────────────────────────────────────────

@router.put("/{model_id}/versions/{version_id}/stage", response_model=ModelVersionResponse)
async def update_version_stage(
    model_id: str, version_id: str, stage_update: StageUpdate,
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    now = datetime.now(timezone.utc)
    new_stage = stage_update.stage.value

    try:
        version = await db.model_versions.find_one({"_id": ObjectId(version_id), "model_id": model_id})
    except Exception:
        raise HTTPException(400, "Invalid version ID")
    if not version:
        raise HTTPException(404, "Model version not found")

    old_stage = version.get("stage", "none")

    # Validate transition
    if new_stage not in VALID_STAGE_TRANSITIONS.get(old_stage, set()):
        raise HTTPException(400, f"Cannot transition from '{old_stage}' → '{new_stage}'")

    # If promoting to production → auto-archive existing production
    if new_stage == "production":
        await db.model_versions.update_many(
            {"model_id": model_id, "stage": "production", "_id": {"$ne": ObjectId(version_id)}},
            {"$set": {"stage": "archived", "updated_at": now},
             "$push": {"stage_history": {"from": "production", "to": "archived",
                                          "by": current_user.get("email"), "at": now.isoformat()}}},
        )
        await _log_activity(db, model_id, None, "auto_archived",
            "Previous production version auto-archived", current_user)

    # If promoting to staging → demote any existing staging
    if new_stage == "staging":
        await db.model_versions.update_many(
            {"model_id": model_id, "stage": "staging", "_id": {"$ne": ObjectId(version_id)}},
            {"$set": {"stage": "none", "updated_at": now},
             "$push": {"stage_history": {"from": "staging", "to": "none",
                                          "by": current_user.get("email"), "at": now.isoformat()}}},
        )

    # Update target version
    await db.model_versions.update_one(
        {"_id": ObjectId(version_id)},
        {
            "$set": {"stage": new_stage, "updated_at": now},
            "$push": {"stage_history": {"from": old_stage, "to": new_stage,
                                         "by": current_user.get("email"), "at": now.isoformat()}},
        },
    )
    await db.models.update_one({"_id": ObjectId(model_id)}, {"$set": {"updated_at": now}})

    action = "promoted_to_production" if new_stage == "production" else \
             "promoted_to_staging" if new_stage == "staging" else \
             "rolled_back" if new_stage == "none" else "archived"
    await _log_activity(db, model_id, version_id, action,
        f"Version {version['version']} {action.replace('_', ' ')} by {current_user.get('email', 'unknown')}",
        current_user)

    try:
        await save_db_state()
    except Exception:
        pass

    updated = await db.model_versions.find_one({"_id": ObjectId(version_id)})
    return _version_resp(updated)


# ── Rollback: restore previous production ─────────────────────────────────

@router.post("/{model_id}/rollback")
async def rollback_model(
    model_id: str, current_user: dict = Depends(get_current_user)
):
    """
    Rollback: archive current production version and restore the most recent
    archived/staging version to production.
    """
    db = get_database()
    now = datetime.now(timezone.utc)

    # Find current production
    current_prod = await db.model_versions.find_one({"model_id": model_id, "stage": "production"})
    if not current_prod:
        raise HTTPException(400, "No production version to roll back from")

    # Find most recent previously-archived version that was once in production
    prev = await db.model_versions.find_one(
        {
            "model_id": model_id,
            "stage": "archived",
            "stage_history.to": "production",
            "_id": {"$ne": current_prod["_id"]},
        },
        sort=[("updated_at", -1)],
    )

    if not prev:
        # Fallback: just archive current production (no previous version)
        raise HTTPException(400, "No previous production version found to rollback to")

    # Archive current production
    await db.model_versions.update_one(
        {"_id": current_prod["_id"]},
        {"$set": {"stage": "archived", "updated_at": now},
         "$push": {"stage_history": {"from": "production", "to": "archived",
                                      "by": current_user.get("email"), "at": now.isoformat(),
                                      "reason": "rollback"}}},
    )

    # Restore previous to production
    await db.model_versions.update_one(
        {"_id": prev["_id"]},
        {"$set": {"stage": "production", "updated_at": now},
         "$push": {"stage_history": {"from": "archived", "to": "production",
                                      "by": current_user.get("email"), "at": now.isoformat(),
                                      "reason": "rollback_restore"}}},
    )
    await db.models.update_one({"_id": ObjectId(model_id)}, {"$set": {"updated_at": now}})

    await _log_activity(db, model_id, str(prev["_id"]), "rollback",
        f"Rolled back from v{current_prod['version']} → v{prev['version']}",
        current_user)

    try:
        await save_db_state()
    except Exception:
        pass

    return {
        "message": f"Rolled back from v{current_prod['version']} to v{prev['version']}",
        "previous_production": current_prod["version"],
        "restored_version": prev["version"],
    }


# ── Register version directly from experiment ──────────────────────────────

@router.post("/{model_id}/register-from-experiment")
async def register_from_experiment(
    model_id: str,
    body: Dict[str, Any] = Body(...),
    current_user: dict = Depends(get_current_user),
):
    """Auto-create a model version from a completed training experiment."""
    db = get_database()
    experiment_id = body.get("experiment_id")
    version_tag = body.get("version")
    description = body.get("description", "")

    if not experiment_id or not version_tag:
        raise HTTPException(400, "experiment_id and version are required")

    exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    if not exp:
        raise HTTPException(404, "Experiment not found")

    # Pull metrics from experiment
    metrics_list = await db.experiment_metrics.find(
        {"experiment_id": experiment_id}
    ).sort("timestamp", -1).to_list(1000)
    metrics: dict = {}
    for m in metrics_list:
        if m["key"] not in metrics:
            metrics[m["key"]] = m["value"]

    # Get model artifact path from training job
    job = await db.training_jobs.find_one({"experiment_id": experiment_id}, sort=[("created_at", -1)])
    file_path = job.get("model_path") if job else None

    version = ModelVersionCreate(
        version=version_tag,
        description=description or f"From experiment: {exp['name']}",
        metrics=metrics,
        experiment_id=experiment_id,
        file_path=file_path,
    )
    return await create_model_version(model_id, version, current_user)


# ── Activity log ──────────────────────────────────────────────────────────

@router.get("/{model_id}/activity")
async def get_model_activity(model_id: str, current_user: dict = Depends(get_current_user)):
    """Return chronological activity log for a model."""
    db = get_database()
    events = await db.model_activity.find({"model_id": model_id}).sort("timestamp", -1).to_list(200)
    return [
        {
            "id": str(e["_id"]),
            "version_id": e.get("version_id"),
            "action": e["action"],
            "message": e["message"],
            "user": e.get("user_email", "system"),
            "timestamp": e["timestamp"].isoformat() if e.get("timestamp") else None,
        }
        for e in events
    ]


# ── Version stage history ──────────────────────────────────────────────────

@router.get("/{model_id}/versions/{version_id}/history")
async def get_version_stage_history(
    model_id: str, version_id: str, current_user: dict = Depends(get_current_user)
):
    db = get_database()
    v = await db.model_versions.find_one({"_id": ObjectId(version_id)})
    if not v:
        raise HTTPException(404, "Version not found")
    return v.get("stage_history", [])


# ── Registry stats ────────────────────────────────────────────────────────

@router.get("/{model_id}/stats")
async def get_model_stats(model_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    versions = await db.model_versions.find({"model_id": model_id}).to_list(200)
    by_stage: dict = {"none": 0, "staging": 0, "production": 0, "archived": 0}
    for v in versions:
        s = v.get("stage", "none")
        by_stage[s] = by_stage.get(s, 0) + 1
    return {"total_versions": len(versions), "by_stage": by_stage}


@router.get("/{model_id}/versions", response_model=List[ModelVersionResponse])
async def list_model_versions(model_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    versions = await db.model_versions.find({"model_id": model_id}).sort("created_at", -1).to_list(100)
    return [_version_resp(v) for v in versions]


# ── Helper ────────────────────────────────────────────────────────────────

async def _log_activity(db, model_id: str, version_id: Optional[str], action: str,
                         message: str, user: dict):
    await db.model_activity.insert_one({
        "model_id": model_id,
        "version_id": version_id,
        "action": action,
        "message": message,
        "user_email": user.get("email", "system"),
        "timestamp": datetime.now(timezone.utc),
    })
