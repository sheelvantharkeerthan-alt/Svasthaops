"""
Notifications API Routes
────────────────────────
Centralized event notification system for the MLOps lifecycle:
  - Training finished (Success / Failed)
  - Deployment failed / Live
  - Data drift detected
  - Retraining completed (Champion vs Challenger)
  - Model promoted to Production / Staging
"""
from fastapi import APIRouter, HTTPException, Depends, Query, Body, status
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any
from bson import ObjectId

from app.core.database import get_database
from app.core.security import get_current_user

router = APIRouter(prefix="/notifications", tags=["Notifications"])


# ── Helper to create notifications from any backend service ─────────────────

async def emit_notification(
    db,
    title: str,
    message: str,
    category: str,  # 'training' | 'deployment' | 'drift' | 'retraining' | 'registry' | 'system'
    severity: str = "info",  # 'info' | 'success' | 'warning' | 'critical'
    user_id: Optional[str] = None,
    link: Optional[str] = None,
    action_label: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> str:
    """Save an event notification to MongoDB."""
    now = datetime.now(timezone.utc)
    doc = {
        "user_id": user_id,
        "title": title,
        "message": message,
        "category": category,
        "severity": severity,
        "read": False,
        "link": link,
        "action_label": action_label,
        "metadata": metadata or {},
        "created_at": now,
    }
    res = await db.notifications.insert_one(doc)
    return str(res.inserted_id)


# ── Default Seeder when list is empty ───────────────────────────────────────

async def _seed_default_notifications_if_empty(db, user_id: str):
    count = await db.notifications.count_documents({})
    if count > 0:
        return

    now = datetime.now(timezone.utc)
    samples = [
        {
            "user_id": user_id,
            "title": "Model Promoted to Production",
            "message": "Iris Random Forest v2.0-retrained successfully promoted to Production stage.",
            "category": "registry",
            "severity": "success",
            "read": False,
            "link": "/models",
            "action_label": "View Registry",
            "created_at": now - timedelta(minutes=5),
        },
        {
            "user_id": user_id,
            "title": "Data Drift Detected on Live Endpoint",
            "message": "Covariate shift detected on 'iris-prod' (PSI = 0.371, p < 0.001). Performance may be degraded.",
            "category": "drift",
            "severity": "warning",
            "read": False,
            "link": "/drift",
            "action_label": "Inspect Drift",
            "created_at": now - timedelta(minutes=22),
        },
        {
            "user_id": user_id,
            "title": "Retraining Pipeline Completed",
            "message": "Automated retraining run finished: Challenger achieved +4.2% accuracy boost over Champion.",
            "category": "retraining",
            "severity": "success",
            "read": False,
            "link": "/retraining",
            "action_label": "Compare in Arena",
            "created_at": now - timedelta(hours=1, minutes=15),
        },
        {
            "user_id": user_id,
            "title": "Training Job Finished",
            "message": "PyTorch Deep Neural Net completed 80 epochs with final test accuracy 94.6%.",
            "category": "training",
            "severity": "success",
            "read": True,
            "link": "/training",
            "action_label": "View Job",
            "created_at": now - timedelta(hours=3),
        },
        {
            "user_id": user_id,
            "title": "Deployment Health Alert",
            "message": "Container port check timed out on 'fraud-detector-v1' replica #1. Auto-healing restarted container.",
            "category": "deployment",
            "severity": "critical",
            "read": True,
            "link": "/deployments",
            "action_label": "View Deployment",
            "created_at": now - timedelta(hours=5),
        },
    ]
    await db.notifications.insert_many(samples)


# ── Query Notifications ────────────────────────────────────────────────────

@router.get("")
async def list_notifications(
    unread_only: bool = Query(default=False),
    category: Optional[str] = Query(None),
    severity: Optional[str] = Query(None),
    limit: int = Query(default=50, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Retrieve user notifications with filtering."""
    db = get_database()
    await _seed_default_notifications_if_empty(db, current_user["id"])

    query: Dict[str, Any] = {
        "$or": [
            {"user_id": current_user["id"]},
            {"user_id": str(current_user["id"])},
            {"user_id": None},
            {"user_id": "system"}
        ]
    }
    if unread_only:
        query["read"] = False
    if category and category != "all":
        query["category"] = category
    if severity and severity != "all":
        query["severity"] = severity

    notifications = await db.notifications.find(query).sort("created_at", -1).limit(limit).to_list(limit)

    return [
        {
            "id": str(n["_id"]),
            "title": n.get("title"),
            "message": n.get("message"),
            "category": n.get("category", "system"),
            "severity": n.get("severity", "info"),
            "read": n.get("read", False),
            "link": n.get("link"),
            "action_label": n.get("action_label"),
            "metadata": n.get("metadata", {}),
            "created_at": n["created_at"].isoformat() if n.get("created_at") else None,
        }
        for n in notifications
    ]


@router.get("/unread-count")
async def get_unread_count(current_user: dict = Depends(get_current_user)):
    """Fast unread badge counter."""
    db = get_database()
    await _seed_default_notifications_if_empty(db, current_user["id"])
    count = await db.notifications.count_documents({"user_id": current_user["id"], "read": False})
    return {"unread_count": count}


# ── Mark Read / Delete ─────────────────────────────────────────────────────

@router.put("/{notification_id}/read")
async def mark_as_read(notification_id: str, current_user: dict = Depends(get_current_user)):
    """Mark single notification as read."""
    db = get_database()
    await db.notifications.update_one(
        {"_id": ObjectId(notification_id), "user_id": current_user["id"]},
        {"$set": {"read": True}}
    )
    return {"message": "Notification marked as read"}


@router.put("/read-all")
async def mark_all_as_read(current_user: dict = Depends(get_current_user)):
    """Mark all user notifications as read."""
    db = get_database()
    await db.notifications.update_many(
        {"user_id": current_user["id"], "read": False},
        {"$set": {"read": True}}
    )
    return {"message": "All notifications marked as read"}


@router.delete("/{notification_id}")
async def delete_notification(notification_id: str, current_user: dict = Depends(get_current_user)):
    """Delete a single notification."""
    db = get_database()
    await db.notifications.delete_one({"_id": ObjectId(notification_id), "user_id": current_user["id"]})
    return {"message": "Notification deleted"}


@router.delete("")
async def clear_all_notifications(current_user: dict = Depends(get_current_user)):
    """Clear all notifications."""
    db = get_database()
    await db.notifications.delete_many({"user_id": current_user["id"]})
    return {"message": "All notifications cleared"}


# ── Notification Channel Preferences ───────────────────────────────────────

@router.get("/settings")
async def get_notification_settings(current_user: dict = Depends(get_current_user)):
    """Get user notification channel routing settings."""
    db = get_database()
    settings = await db.notification_settings.find_one({"user_id": current_user["id"]})
    if not settings:
        return {
            "in_app_enabled": True,
            "email_enabled": True,
            "slack_webhook_enabled": False,
            "slack_webhook_url": "",
            "notify_training_finished": True,
            "notify_deployment_failed": True,
            "notify_drift_detected": True,
            "notify_retraining_completed": True,
            "notify_model_promoted": True,
        }

    return {
        "in_app_enabled": settings.get("in_app_enabled", True),
        "email_enabled": settings.get("email_enabled", True),
        "slack_webhook_enabled": settings.get("slack_webhook_enabled", False),
        "slack_webhook_url": settings.get("slack_webhook_url", ""),
        "notify_training_finished": settings.get("notify_training_finished", True),
        "notify_deployment_failed": settings.get("notify_deployment_failed", True),
        "notify_drift_detected": settings.get("notify_drift_detected", True),
        "notify_retraining_completed": settings.get("notify_retraining_completed", True),
        "notify_model_promoted": settings.get("notify_model_promoted", True),
    }


@router.put("/settings")
async def update_notification_settings(
    payload: Dict[str, Any] = Body(...),
    current_user: dict = Depends(get_current_user),
):
    """Save notification channel routing preferences."""
    db = get_database()
    await db.notification_settings.update_one(
        {"user_id": current_user["id"]},
        {"$set": payload},
        upsert=True,
    )
    return {"message": "Notification preferences updated"}


# ── Test Emitter (Trigger All 5 Example Notification Types) ────────────────

@router.post("/test")
async def trigger_test_notification(
    payload: Dict[str, Any] = Body(...),
    current_user: dict = Depends(get_current_user),
):
    """
    Trigger one of the 5 canonical MLOps notification examples:
      - 'training_finished'
      - 'deployment_failed'
      - 'drift_detected'
      - 'retraining_completed'
      - 'model_promoted'
    """
    db = get_database()
    event_type = payload.get("event_type", "training_finished")

    templates = {
        "training_finished": {
            "title": "Training Run Finished Successfully",
            "message": "Model training job completed (Accuracy: 95.8%, F1: 0.952, Duration: 42s). Model artifact saved.",
            "category": "training",
            "severity": "success",
            "link": "/training",
            "action_label": "View Job Details",
        },
        "deployment_failed": {
            "title": "Container Deployment Failed",
            "message": "Inference service container 'credit-risk-v1' failed liveness probe on port 8080 (Exit code: 137 OOM).",
            "category": "deployment",
            "severity": "critical",
            "link": "/deployments",
            "action_label": "Inspect Logs",
        },
        "drift_detected": {
            "title": "Critical Data Drift Detected",
            "message": "Covariate distribution drift detected on live endpoint (Dataset Drift Score: 48.5%, PSI: 0.38). Model retraining recommended.",
            "category": "drift",
            "severity": "warning",
            "link": "/drift",
            "action_label": "Inspect Drift Report",
        },
        "retraining_completed": {
            "title": "Model Retraining Completed",
            "message": "Challenger model 'v2.0-retrained' evaluated: Accuracy improved from 88.2% → 93.6% (+5.4%).",
            "category": "retraining",
            "severity": "success",
            "link": "/retraining",
            "action_label": "Open Arena Benchmark",
        },
        "model_promoted": {
            "title": "Model Version Promoted to Production",
            "message": "Version 'v2.0-retrained' is now live in Production. Previous version auto-archived with rollback enabled.",
            "category": "registry",
            "severity": "success",
            "link": "/models",
            "action_label": "View in Registry",
        },
    }

    item = templates.get(event_type, templates["training_finished"])
    nid = await emit_notification(
        db,
        title=item["title"],
        message=item["message"],
        category=item["category"],
        severity=item["severity"],
        user_id=current_user["id"],
        link=item["link"],
        action_label=item["action_label"],
    )

    return {
        "message": f"Test notification '{event_type}' fired successfully!",
        "notification_id": nid,
        "notification": item,
    }
