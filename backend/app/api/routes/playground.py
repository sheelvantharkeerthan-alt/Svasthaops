"""
API Playground proxy routes
───────────────────────────
Proxies test requests through the platform to deployed model endpoints,
persists request history per user, and provides collection management.
"""
from fastapi import APIRouter, HTTPException, Depends, Body, Query
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from bson import ObjectId
from app.core.database import get_database
from app.core.security import get_current_user

router = APIRouter(prefix="/playground", tags=["API Playground"])


# ── Proxy request to a deployment endpoint ────────────────────────────────

@router.post("/proxy/{deployment_id}")
async def proxy_request(
    deployment_id: str,
    body: Dict[str, Any] = Body(...),
    path: str = Query(default="/predict"),
    method: str = Query(default="POST"),
    current_user: dict = Depends(get_current_user),
):
    """
    Proxy a playground request to a deployed model service.
    Records request + response in history.
    """
    import time
    db = get_database()
    now = datetime.now(timezone.utc)

    dep = await db.deployments.find_one({"_id": ObjectId(deployment_id)})
    if not dep:
        raise HTTPException(404, "Deployment not found")

    endpoint_url = dep.get("endpoint_url")
    status_code  = 200
    response_body: Any = None
    error: Optional[str] = None
    latency_ms: float = 0.0

    full_url = f"{endpoint_url}{path}" if endpoint_url else f"http://localhost:{dep.get('port', 8080)}{path}"

    t0 = time.perf_counter()

    if endpoint_url and dep.get("status") == "running":
        # Try real HTTP request
        try:
            import httpx
            async with httpx.AsyncClient(timeout=15.0) as client:
                if method.upper() == "GET":
                    resp = await client.get(full_url)
                else:
                    resp = await client.post(full_url, json=body)
                status_code  = resp.status_code
                response_body = resp.json()
        except Exception as e:
            error = str(e)
            response_body = _simulate_response(dep, path, body)
            status_code = 200
    else:
        # Simulate response
        response_body = _simulate_response(dep, path, body)

    latency_ms = (time.perf_counter() - t0) * 1000

    # Persist history record
    hist_doc = {
        "user_id":       current_user["id"],
        "deployment_id": deployment_id,
        "deployment_name": dep.get("name"),
        "model_name":    dep.get("model_name"),
        "version_tag":   dep.get("version_tag"),
        "path":          path,
        "method":        method.upper(),
        "request_body":  body if method.upper() != "GET" else {},
        "response_body": response_body,
        "status_code":   status_code,
        "latency_ms":    round(latency_ms, 2),
        "error":         error,
        "url":           full_url,
        "timestamp":     now,
    }
    result = await db.playground_history.insert_one(hist_doc)

    # Increment deployment request counter
    await db.deployments.update_one(
        {"_id": ObjectId(deployment_id)},
        {"$inc": {"request_count": 1}},
    )

    return {
        "id":            str(result.inserted_id),
        "status_code":   status_code,
        "response":      response_body,
        "latency_ms":    round(latency_ms, 2),
        "url":           full_url,
        "method":        method.upper(),
        "simulated":     (not endpoint_url or dep.get("status") != "running"),
        "error":         error,
        "timestamp":     now.isoformat(),
    }


# ── Request history ────────────────────────────────────────────────────────

@router.get("/history")
async def get_history(
    deployment_id: Optional[str] = Query(None),
    limit: int = Query(default=50, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Return request history for the current user."""
    db = get_database()
    query: Dict[str, Any] = {"user_id": current_user["id"]}
    if deployment_id:
        query["deployment_id"] = deployment_id

    records = await db.playground_history.find(query).sort("timestamp", -1).limit(limit).to_list(limit)
    return [
        {
            "id":              str(r["_id"]),
            "deployment_id":   r.get("deployment_id"),
            "deployment_name": r.get("deployment_name"),
            "model_name":      r.get("model_name"),
            "version_tag":     r.get("version_tag"),
            "path":            r.get("path", "/predict"),
            "method":          r.get("method", "POST"),
            "request_body":    r.get("request_body", {}),
            "response_body":   r.get("response_body"),
            "status_code":     r.get("status_code", 200),
            "latency_ms":      r.get("latency_ms", 0),
            "url":             r.get("url"),
            "timestamp":       r["timestamp"].isoformat() if r.get("timestamp") else None,
        }
        for r in records
    ]


@router.delete("/history")
async def clear_history(
    deployment_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Clear request history (optionally filtered to one deployment)."""
    db = get_database()
    query: Dict[str, Any] = {"user_id": current_user["id"]}
    if deployment_id:
        query["deployment_id"] = deployment_id
    result = await db.playground_history.delete_many(query)
    return {"deleted": result.deleted_count}


# ── Saved collections ──────────────────────────────────────────────────────

@router.get("/collections")
async def list_collections(current_user: dict = Depends(get_current_user)):
    db = get_database()
    cols = await db.playground_collections.find({"user_id": current_user["id"]}).sort("created_at", -1).to_list(100)
    return [
        {
            "id":   str(c["_id"]),
            "name": c["name"],
            "deployment_id": c.get("deployment_id"),
            "requests": c.get("requests", []),
            "created_at": c["created_at"].isoformat() if c.get("created_at") else None,
        }
        for c in cols
    ]


@router.post("/collections")
async def save_to_collection(
    body: Dict[str, Any] = Body(...),
    current_user: dict = Depends(get_current_user),
):
    """Save a request to a named collection for reuse."""
    db = get_database()
    now = datetime.now(timezone.utc)
    name    = body.get("name", "My Collection")
    req_obj = body.get("request", {})

    existing = await db.playground_collections.find_one(
        {"user_id": current_user["id"], "name": name}
    )
    if existing:
        await db.playground_collections.update_one(
            {"_id": existing["_id"]},
            {"$push": {"requests": req_obj}, "$set": {"updated_at": now}},
        )
        return {"id": str(existing["_id"]), "message": "Request added to collection"}

    result = await db.playground_collections.insert_one({
        "user_id":    current_user["id"],
        "name":       name,
        "deployment_id": body.get("deployment_id"),
        "requests":   [req_obj],
        "created_at": now,
        "updated_at": now,
    })
    return {"id": str(result.inserted_id), "message": "Collection created"}


@router.delete("/collections/{col_id}")
async def delete_collection(col_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    await db.playground_collections.delete_one(
        {"_id": ObjectId(col_id), "user_id": current_user["id"]}
    )
    return {"message": "Collection deleted"}


# ── Stats ──────────────────────────────────────────────────────────────────

@router.get("/stats")
async def playground_stats(current_user: dict = Depends(get_current_user)):
    db = get_database()
    records = await db.playground_history.find({"user_id": current_user["id"]}).to_list(10000)
    total     = len(records)
    success   = sum(1 for r in records if 200 <= r.get("status_code", 200) < 300)
    avg_lat   = sum(r.get("latency_ms", 0) for r in records) / max(total, 1)
    by_dep: Dict[str, int] = {}
    for r in records:
        k = r.get("deployment_name", "unknown")
        by_dep[k] = by_dep.get(k, 0) + 1
    top_dep = max(by_dep, key=lambda k: by_dep[k]) if by_dep else None
    return {
        "total_requests": total,
        "success_count":  success,
        "avg_latency_ms": round(avg_lat, 2),
        "top_deployment": top_dep,
        "by_deployment":  by_dep,
    }


# ── Helpers ────────────────────────────────────────────────────────────────

def _simulate_response(dep: dict, path: str, body: dict) -> Any:
    """Generate a realistic simulated response for any path."""
    import random, math
    name    = dep.get("model_name", "model")
    version = dep.get("version_tag", "1.0")

    if path in ("/health", "/healthz"):
        return {"status": "healthy", "model": name, "version": version, "requests": 0, "uptime": 12345.0}

    if path == "/info":
        return {"name": name, "version": version, "framework": dep.get("framework", "sklearn"), "status": "running"}

    if path == "/metrics":
        return {"requests_total": random.randint(10, 500), "errors_total": random.randint(0, 3),
                "avg_latency_ms": round(random.uniform(5, 80), 2), "error_rate": round(random.uniform(0, 0.05), 4)}

    # /predict fallback
    instances = body.get("instances", [[]])
    n = len(instances) if isinstance(instances, list) else 1
    preds = [round(random.uniform(0, 2)) for _ in range(n)]
    response: Dict[str, Any] = {
        "predictions": preds,
        "model_name": name, "model_version": version,
        "latency_ms": round(random.uniform(5, 50), 2),
        "_simulated": True,
    }
    if body.get("return_proba"):
        response["probabilities"] = [[round(random.uniform(0, 1), 3) for _ in range(3)] for _ in range(n)]
    return response
