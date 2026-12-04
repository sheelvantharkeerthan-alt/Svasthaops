"""
Data Drift Detection API Routes
───────────────────────────────
Monitors covariate drift and statistical distribution changes between
training baseline data and live production inference requests.
"""
from fastapi import APIRouter, HTTPException, Depends, Query, Body, status
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any, Tuple
from bson import ObjectId
import numpy as np

from app.core.database import get_database
from app.core.security import get_current_user
from app.ml.drift_detector import (
    compute_feature_drift,
    compute_distribution_bins,
    get_default_dataset_features,
    generate_drifted_data,
    compute_summary_stats,
)

router = APIRouter(prefix="/drift", tags=["Data Drift Detection"])


# ── Helper to extract live data from playground requests ───────────────────

async def _get_live_and_baseline_data(
    db, dep: dict, force_drift_type: Optional[str] = None, force_severity: float = 0.5
) -> Tuple[List[str], np.ndarray, np.ndarray, str]:
    """
    Extract or generate baseline and live data for a deployment.
    Pulls real requests from playground_history if available; otherwise generates
    realistic live traffic based on stored deployment drift settings.
    """
    dataset_name = dep.get("dataset_name") or dep.get("tags", ["iris"])[0] if dep.get("tags") else "iris"
    feature_names, baseline_matrix = get_default_dataset_features(dataset_name)

    dep_id = str(dep["_id"])
    drift_settings = dep.get("drift_settings", {})
    drift_type = force_drift_type or drift_settings.get("drift_type", "none")
    severity = force_severity if force_drift_type else drift_settings.get("severity", 0.5)

    # Check for real playground requests
    recs = await db.playground_history.find(
        {"deployment_id": dep_id, "request_body.instances": {"$exists": True}}
    ).sort("timestamp", -1).limit(300).to_list(300)

    extracted_rows = []
    for r in recs:
        body = r.get("request_body", {})
        instances = body.get("instances", [])
        if isinstance(instances, list):
            for row in instances:
                if isinstance(row, list) and len(row) == len(feature_names):
                    try:
                        extracted_rows.append([float(x) for x in row])
                    except (ValueError, TypeError):
                        pass

    if len(extracted_rows) >= 30 and not force_drift_type:
        target_matrix = np.array(extracted_rows)
    else:
        # Generate simulated production stream according to configuration
        target_matrix = generate_drifted_data(
            baseline_matrix,
            drift_type=drift_type,
            severity=severity,
            sample_count=max(120, len(extracted_rows) if extracted_rows else 150),
            seed=int(datetime.now(timezone.utc).timestamp()) % 10000 + hash(dep_id) % 1000,
        )

    return feature_names, baseline_matrix, target_matrix, drift_type


# ── Overview across all deployments ─────────────────────────────────────────

@router.get("/overview")
async def get_drift_overview(current_user: dict = Depends(get_current_user)):
    """Platform-wide data drift summary across all deployed models."""
    db = get_database()
    deps = await db.deployments.find({"status": {"$in": ["running", "unhealthy", "stopped"]}}).to_list(200)

    total_models = len(deps)
    drifted_count = 0
    warning_count = 0
    stable_count = 0
    all_drift_scores = []
    total_features_tracked = 0
    drifted_features_total = 0

    for d in deps:
        ds = d.get("drift_summary", {})
        score = ds.get("dataset_drift_score", 0.0)
        status_val = ds.get("status", "stable")

        all_drift_scores.append(score)
        if status_val == "drifted":
            drifted_count += 1
        elif status_val == "warning":
            warning_count += 1
        else:
            stable_count += 1

        total_features_tracked += ds.get("total_features", 4)
        drifted_features_total += ds.get("drifted_features_count", 0)

    # Active drift alerts
    alerts = await db.monitoring_alerts.find({"type": "data_drift", "resolved": False}).to_list(100)

    avg_score = round(sum(all_drift_scores) / max(len(all_drift_scores), 1), 1)

    return {
        "total_monitored_deployments": total_models,
        "drifted_deployments": drifted_count,
        "warning_deployments": warning_count,
        "stable_deployments": stable_count,
        "avg_dataset_drift_score": avg_score,
        "total_features_tracked": total_features_tracked,
        "total_drifted_features": drifted_features_total,
        "active_drift_alerts_count": len(alerts),
    }


# ── Monitored Deployments List ─────────────────────────────────────────────

@router.get("/deployments")
async def list_drift_deployments(current_user: dict = Depends(get_current_user)):
    """List all deployed models with their latest data drift status."""
    db = get_database()
    deps = await db.deployments.find({}).sort("created_at", -1).to_list(200)

    results = []
    for d in deps:
        dep_id = str(d["_id"])
        summary = d.get("drift_summary")

        # If no summary exists, compute initial baseline
        if not summary:
            f_names, base_mat, target_mat, d_type = await _get_live_and_baseline_data(db, d)
            feature_results = []
            for i, fname in enumerate(f_names):
                f_res = compute_feature_drift(fname, base_mat[:, i], target_mat[:, i])
                feature_results.append(f_res)

            drifted_f = sum(1 for f in feature_results if f["is_drifted"])
            warning_f = sum(1 for f in feature_results if f["has_warning"])
            avg_score = sum(f["drift_score"] for f in feature_results) / max(1, len(feature_results))

            status_val = "drifted" if drifted_f > 0 else ("warning" if warning_f > 0 else "stable")
            summary = {
                "status": status_val,
                "dataset_drift_score": round(avg_score, 1),
                "drifted_features_count": drifted_f,
                "warning_features_count": warning_f,
                "total_features": len(f_names),
                "baseline_samples": base_mat.shape[0],
                "target_samples": target_mat.shape[0],
                "drift_type": d_type,
                "last_evaluated": datetime.now(timezone.utc).isoformat(),
            }
            await db.deployments.update_one({"_id": ObjectId(dep_id)}, {"$set": {"drift_summary": summary}})

        results.append({
            "id": dep_id,
            "name": d.get("name"),
            "model_name": d.get("model_name"),
            "version_tag": d.get("version_tag"),
            "framework": d.get("framework"),
            "status": d.get("status"),
            "drift_summary": summary,
        })

    return results


# ── Full Drift Report for a Deployment ─────────────────────────────────────

@router.get("/deployments/{dep_id}/report")
async def get_deployment_drift_report(
    dep_id: str,
    p_threshold: float = Query(default=0.05, ge=0.001, le=0.5),
    psi_threshold: float = Query(default=0.20, ge=0.05, le=1.0),
    current_user: dict = Depends(get_current_user),
):
    """
    Generate comprehensive statistical drift report for a deployment.
    Calculates KS-test, PSI, Wasserstein distance and dual histograms for all features.
    """
    db = get_database()
    dep = await db.deployments.find_one({"_id": ObjectId(dep_id)})
    if not dep:
        raise HTTPException(404, "Deployment not found")

    feature_names, base_mat, target_mat, drift_type = await _get_live_and_baseline_data(db, dep)

    feature_reports = []
    for i, fname in enumerate(feature_names):
        b_col = base_mat[:, i] if i < base_mat.shape[1] else np.array([])
        t_col = target_mat[:, i] if i < target_mat.shape[1] else np.array([])

        f_res = compute_feature_drift(
            fname, b_col, t_col,
            p_value_threshold=p_threshold,
            psi_threshold=psi_threshold,
        )
        feature_reports.append(f_res)

    drifted_count = sum(1 for f in feature_reports if f["is_drifted"])
    warning_count = sum(1 for f in feature_reports if f["has_warning"])
    avg_drift_score = round(sum(f["drift_score"] for f in feature_reports) / max(1, len(feature_reports)), 1)

    overall_status = "drifted" if drifted_count > 0 else ("warning" if warning_count > 0 else "stable")
    dataset_drift_pct = round((drifted_count / max(1, len(feature_reports))) * 100, 1)

    # Automated recommendations
    recommendations = []
    if overall_status == "drifted":
        drifted_names = [f["feature_name"] for f in feature_reports if f["is_drifted"]]
        recommendations.append(
            f"Significant drift detected in {len(drifted_names)} feature(s): {', '.join(drifted_names)}. Model performance in production may be compromised."
        )
        recommendations.append(
            "Recommended Action: Trigger an automated retraining pipeline with the newly collected production data samples."
        )
        recommendations.append(
            "Recommended Action: Inspect upstream data ingestion pipelines for sensor shifts, schema anomalies, or unexpected unit conversions."
        )
    elif overall_status == "warning":
        warning_names = [f["feature_name"] for f in feature_reports if f["has_warning"]]
        recommendations.append(
            f"Moderate distribution shift observed in {len(warning_names)} feature(s): {', '.join(warning_names)}. PSI is between 0.10 and 0.20."
        )
        recommendations.append(
            "Recommended Action: Set a high-frequency monitoring window and monitor prediction confidence scores in the API Playground."
        )
    else:
        recommendations.append(
            "All input feature distributions align with training baselines. KS p-values > 0.05 and PSI < 0.10."
        )
        recommendations.append("Recommended Action: Model is safe for continued high-traffic serving.")

    now_iso = datetime.now(timezone.utc).isoformat()

    # Update summary in DB
    summary_doc = {
        "status": overall_status,
        "dataset_drift_score": avg_drift_score,
        "drifted_features_count": drifted_count,
        "warning_features_count": warning_count,
        "total_features": len(feature_names),
        "baseline_samples": base_mat.shape[0],
        "target_samples": target_mat.shape[0],
        "drift_type": drift_type,
        "last_evaluated": now_iso,
    }
    await db.deployments.update_one({"_id": ObjectId(dep_id)}, {"$set": {"drift_summary": summary_doc}})

    # Trigger or resolve alert
    if overall_status == "drifted":
        existing_alert = await db.monitoring_alerts.find_one({
            "deployment_id": dep_id, "type": "data_drift", "resolved": False
        })
        if not existing_alert:
            await db.monitoring_alerts.insert_one({
                "deployment_id": dep_id,
                "deployment_name": dep.get("name"),
                "type": "data_drift",
                "severity": "critical",
                "message": f"Data drift detected on {dep.get('name')}: {drifted_count}/{len(feature_names)} features drifted (Score: {avg_drift_score}%)",
                "resolved": False,
                "created_at": datetime.now(timezone.utc),
            })
    elif overall_status == "stable":
        # Resolve any open drift alert for this deployment
        await db.monitoring_alerts.update_many(
            {"deployment_id": dep_id, "type": "data_drift", "resolved": False},
            {"$set": {"resolved": True, "resolved_at": datetime.now(timezone.utc)}}
        )

    return {
        "deployment_id": dep_id,
        "deployment_name": dep.get("name"),
        "model_name": dep.get("model_name"),
        "version_tag": dep.get("version_tag"),
        "overall_status": overall_status,
        "dataset_drift_score": avg_drift_score,
        "dataset_drift_pct": dataset_drift_pct,
        "drifted_features_count": drifted_count,
        "warning_features_count": warning_count,
        "total_features": len(feature_names),
        "baseline_samples": base_mat.shape[0],
        "target_samples": target_mat.shape[0],
        "current_drift_simulation": drift_type,
        "p_value_threshold": p_threshold,
        "psi_threshold": psi_threshold,
        "features": feature_reports,
        "recommendations": recommendations,
        "evaluated_at": now_iso,
    }


# ── Single Feature Deep-Dive ───────────────────────────────────────────────

@router.get("/deployments/{dep_id}/feature/{feature_name}")
async def get_feature_deep_dive(
    dep_id: str,
    feature_name: str,
    current_user: dict = Depends(get_current_user),
):
    """High-resolution distribution & quantile comparison for a single feature."""
    db = get_database()
    dep = await db.deployments.find_one({"_id": ObjectId(dep_id)})
    if not dep:
        raise HTTPException(404, "Deployment not found")

    feature_names, base_mat, target_mat, _ = await _get_live_and_baseline_data(db, dep)

    if feature_name not in feature_names:
        raise HTTPException(404, f"Feature '{feature_name}' not found in model schema")

    idx = feature_names.index(feature_name)
    b_col = base_mat[:, idx]
    t_col = target_mat[:, idx]

    f_res = compute_feature_drift(feature_name, b_col, t_col)
    high_res_bins = compute_distribution_bins(b_col, t_col, num_bins=25)

    # Compute CDF points
    sorted_b = np.sort(b_col)
    sorted_t = np.sort(t_col)
    cdf_eval_pts = np.linspace(min(sorted_b[0], sorted_t[0]), max(sorted_b[-1], sorted_t[-1]), 30)

    cdf_data = []
    for pt in cdf_eval_pts:
        b_cdf = np.searchsorted(sorted_b, pt, side='right') / len(sorted_b)
        t_cdf = np.searchsorted(sorted_t, pt, side='right') / len(sorted_t)
        cdf_data.append({
            "val": round(float(pt), 2),
            "baseline_cdf": round(float(b_cdf), 4),
            "target_cdf": round(float(t_cdf), 4),
        })

    return {
        "feature_name": feature_name,
        "metrics": f_res,
        "high_res_bins": high_res_bins,
        "cdf_curve": cdf_data,
        "baseline_stats": compute_summary_stats(b_col),
        "target_stats": compute_summary_stats(t_col),
    }


# ── Interactive Drift Simulation (Test what happens on data drift) ──────────

@router.post("/deployments/{dep_id}/simulate")
async def simulate_drift_scenario(
    dep_id: str,
    payload: Dict[str, Any] = Body(...),
    current_user: dict = Depends(get_current_user),
):
    """
    Inject a simulated data drift scenario to test the monitoring & drift detection pipeline.
    Payload: { "drift_type": "none" | "mean_shift" | "variance_increase" | "outlier_spike" | "skew_shift", "severity": 0.5, "sample_count": 150 }
    """
    db = get_database()
    dep = await db.deployments.find_one({"_id": ObjectId(dep_id)})
    if not dep:
        raise HTTPException(404, "Deployment not found")

    drift_type = payload.get("drift_type", "mean_shift")
    severity = float(payload.get("severity", 0.6))
    sample_count = int(payload.get("sample_count", 150))

    # Update drift configuration in deployment doc
    drift_settings = {
        "drift_type": drift_type,
        "severity": severity,
        "sample_count": sample_count,
        "simulated_at": datetime.now(timezone.utc),
    }
    await db.deployments.update_one(
        {"_id": ObjectId(dep_id)},
        {"$set": {"drift_settings": drift_settings}}
    )

    # Immediately recalculate drift report
    report = await get_deployment_drift_report(dep_id, current_user=current_user)
    return {
        "message": f"Drift scenario '{drift_type}' (severity {severity}) injected successfully",
        "report": report,
    }


# ── Reset / Check Drift ───────────────────────────────────────────────────

@router.post("/deployments/{dep_id}/check")
async def check_deployment_drift(
    dep_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Trigger on-demand drift re-check."""
    return await get_deployment_drift_report(dep_id, current_user=current_user)


# ── Drift Alerts ───────────────────────────────────────────────────────────

@router.get("/alerts")
async def get_drift_alerts(
    resolved: Optional[bool] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Get active or resolved data drift alerts."""
    db = get_database()
    query = {"type": "data_drift"}
    if resolved is not None:
        query["resolved"] = resolved

    alerts = await db.monitoring_alerts.find(query).sort("created_at", -1).to_list(100)
    return [
        {
            "id": str(a["_id"]),
            "deployment_id": a.get("deployment_id"),
            "deployment_name": a.get("deployment_name"),
            "type": a.get("type"),
            "severity": a.get("severity", "critical"),
            "message": a.get("message"),
            "resolved": a.get("resolved", False),
            "created_at": a["created_at"].isoformat() if a.get("created_at") else None,
            "resolved_at": a["resolved_at"].isoformat() if a.get("resolved_at") else None,
        }
        for a in alerts
    ]


@router.post("/alerts/{alert_id}/resolve")
async def resolve_drift_alert(alert_id: str, current_user: dict = Depends(get_current_user)):
    """Resolve a data drift alert."""
    db = get_database()
    now = datetime.now(timezone.utc)
    await db.monitoring_alerts.update_one(
        {"_id": ObjectId(alert_id)},
        {"$set": {"resolved": True, "resolved_at": now}},
    )
    return {"message": "Drift alert marked as resolved"}
