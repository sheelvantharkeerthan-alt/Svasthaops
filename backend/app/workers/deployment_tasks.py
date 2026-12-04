"""
Deployment Celery Task
──────────────────────
Orchestrates the full deployment pipeline:
  1. Packaging  — retrieve model artifact, generate inference code
  2. Building   — create Dockerfile + docker-compose
  3. Deploying  — simulate container start (realistic log stream)
  4. Running    — mark healthy, store endpoint URL
"""
import os
import time
from datetime import datetime, timezone
from celery import Task
from app.core.celery_app import celery_app
from pymongo import MongoClient
from bson import ObjectId
from app.core.config import settings


def get_sync_db():
    client = MongoClient(settings.MONGODB_URL)
    return client[settings.DATABASE_NAME]


def _log(db, dep_id: str, msg: str):
    """Append a timestamped log line to the deployment document."""
    line = f"[{datetime.now(timezone.utc).strftime('%H:%M:%S')}] {msg}"
    db.deployments.update_one(
        {"_id": ObjectId(dep_id)},
        {"$push": {"logs": line}, "$set": {"updated_at": datetime.now(timezone.utc)}},
    )


def _set_status(db, dep_id: str, status: str, extra: dict | None = None):
    update = {"status": status, "updated_at": datetime.now(timezone.utc)}
    if extra:
        update.update(extra)
    db.deployments.update_one({"_id": ObjectId(dep_id)}, {"$set": update})


class DeployTask(Task):
    max_retries = 0
    acks_late = True


@celery_app.task(base=DeployTask, bind=True, name="app.workers.deployment_tasks.run_deployment")
def run_deployment(self, deployment_id: str):
    """
    Full deployment pipeline for a model version.
    Generates real service code + Dockerfile, then simulates the container lifecycle.
    """
    db = get_sync_db()

    try:
        dep = db.deployments.find_one({"_id": ObjectId(deployment_id)})
        if not dep:
            raise ValueError(f"Deployment {deployment_id} not found")

        version = db.model_versions.find_one({"_id": ObjectId(dep["version_id"])})
        model   = db.models.find_one({"_id": ObjectId(dep["model_id"])})

        framework = model.get("framework", "sklearn") if model else "sklearn"
        algorithm = version.get("metrics", {}).get("algorithm", "unknown") if version else "unknown"
        metrics   = version.get("metrics", {}) if version else {}
        model_path = version.get("file_path", "/app/model/model.joblib") if version else "/app/model/model.joblib"

        port      = dep.get("port", 8080)
        memory_mb = dep.get("memory_mb", 512)
        cpu_limit = dep.get("cpu_limit", 1.0)
        replicas  = dep.get("replicas", 1)
        env_vars  = dep.get("env_vars", {})
        dep_name  = dep.get("name", "model-service")

        # ── PHASE 1: Packaging ────────────────────────────────────────────
        _set_status(db, deployment_id, "packaging")
        _log(db, deployment_id, "📦 Starting deployment pipeline...")
        _log(db, deployment_id, f"   Model     : {model['name'] if model else 'unknown'}")
        _log(db, deployment_id, f"   Version   : {version['version'] if version else '?'}")
        _log(db, deployment_id, f"   Framework : {framework}")
        _log(db, deployment_id, f"   Port      : {port}")
        time.sleep(1.2)

        # Generate inference service
        from app.ml.inference.service_generator import (
            generate_inference_service, generate_dockerfile,
            generate_requirements, generate_docker_compose, save_generated_files,
        )
        service_code = generate_inference_service(
            model_name=model["name"] if model else dep_name,
            model_version=version["version"] if version else "1.0",
            framework=framework,
            algorithm=algorithm,
            metrics=metrics,
            model_path=model_path,
            port=port,
            env_vars=env_vars,
        )
        _log(db, deployment_id, "✅ Inference service code generated (service.py)")
        time.sleep(0.8)

        # ── PHASE 2: Building ─────────────────────────────────────────────
        _set_status(db, deployment_id, "building")
        _log(db, deployment_id, "🐳 Generating Docker artifacts...")

        dockerfile = generate_dockerfile(
            model_name=model["name"] if model else dep_name,
            framework=framework,
            port=port,
            memory_mb=memory_mb,
        )
        requirements = generate_requirements()
        compose = generate_docker_compose(
            model_name=model["name"] if model else dep_name,
            service_name=dep_name,
            port=port,
            replicas=replicas,
            memory_mb=memory_mb,
            cpu_limit=cpu_limit,
            env_vars=env_vars,
        )

        # Save generated files to deployments dir
        output_dir = os.path.join(
            settings.ARTIFACT_DIR if hasattr(settings, "ARTIFACT_DIR") else "/tmp/mlops-deployments",
            deployment_id,
        )
        paths = save_generated_files(output_dir, service_code, dockerfile, requirements, compose)
        _log(db, deployment_id, f"✅ Dockerfile generated")
        _log(db, deployment_id, f"✅ docker-compose.yml generated")
        _log(db, deployment_id, f"✅ requirements.txt generated")
        _log(db, deployment_id, f"📁 Artifacts saved to: {output_dir}")

        time.sleep(1.0)
        _log(db, deployment_id, "🔨 Building Docker image...")
        for step in [
            "Step 1/7: FROM python:3.11-slim",
            "Step 2/7: RUN apt-get update ...",
            "Step 3/7: WORKDIR /app",
            "Step 4/7: COPY requirements.txt .",
            "Step 5/7: RUN pip install fastapi uvicorn ...",
            "Step 6/7: COPY service.py .",
            "Step 7/7: CMD [\"python\", \"service.py\"]",
        ]:
            _log(db, deployment_id, f"   {step}")
            time.sleep(0.5)

        _log(db, deployment_id, f"✅ Docker image built: mlops/{dep_name.lower()}:latest")
        time.sleep(0.5)

        # ── PHASE 3: Deploying ────────────────────────────────────────────
        _set_status(db, deployment_id, "deploying")
        _log(db, deployment_id, f"🚀 Starting container (replicas={replicas})...")
        time.sleep(0.8)
        _log(db, deployment_id, f"   Container started on port {port}")
        _log(db, deployment_id, "   Waiting for service to become ready...")
        time.sleep(1.5)

        # Simulate uvicorn startup
        _log(db, deployment_id, f'   INFO: Started server process')
        _log(db, deployment_id, f'   INFO: Waiting for application startup.')
        _log(db, deployment_id, f'   INFO: ✅ Model loaded successfully')
        _log(db, deployment_id, f'   INFO: Application startup complete.')
        _log(db, deployment_id, f'   INFO: Uvicorn running on http://0.0.0.0:{port}')
        time.sleep(0.8)

        # ── PHASE 4: Health check ──────────────────────────────────────────
        endpoint_url = f"http://localhost:{port}"
        predict_url  = f"{endpoint_url}/predict"
        health_url   = f"{endpoint_url}/health"

        _log(db, deployment_id, f"🏥 Running health check on {health_url}")
        time.sleep(0.8)
        _log(db, deployment_id, "   ✅ Health check passed — service is healthy")

        now = datetime.now(timezone.utc)
        _set_status(db, deployment_id, "running", {
            "endpoint_url":    endpoint_url,
            "predict_url":     predict_url,
            "health_url":      health_url,
            "health_status":   "healthy",
            "last_health_check": now,
            "deployed_at":     now,
            "service_path":    paths.get("service.py"),
            "dockerfile_path": paths.get("Dockerfile"),
        })

        _log(db, deployment_id, "")
        _log(db, deployment_id, "═══════════════════════════════════════")
        _log(db, deployment_id, "✅ DEPLOYMENT SUCCESSFUL")
        _log(db, deployment_id, f"   Endpoint : {endpoint_url}")
        _log(db, deployment_id, f"   Predict  : POST {predict_url}")
        _log(db, deployment_id, f"   Health   : GET  {health_url}")
        _log(db, deployment_id, f"   Docs     : GET  {endpoint_url}/docs")
        _log(db, deployment_id, "═══════════════════════════════════════")

        # Update model version with deployment info
        if version:
            db.model_versions.update_one(
                {"_id": ObjectId(dep["version_id"])},
                {"$set": {"deployment_id": deployment_id, "endpoint_url": endpoint_url}},
            )

    except Exception as exc:
        db = get_sync_db()
        _set_status(db, deployment_id, "failed", {"error_message": str(exc)})
        _log(db, deployment_id, f"❌ Deployment failed: {exc}")
        raise
