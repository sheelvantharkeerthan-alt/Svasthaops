"""
Celery training tasks — execute ML training jobs asynchronously.
"""
import os
import time
import tempfile
from datetime import datetime, timezone
from celery import Task
from app.core.celery_app import celery_app
from pymongo import MongoClient
from app.core.config import settings


def get_sync_db():
    """Get synchronous MongoDB connection for Celery workers."""
    client = MongoClient(settings.MONGODB_URL)
    return client[settings.DATABASE_NAME]


class TrainingTask(Task):
    """Base task class with error handling."""
    autoretry_for = (Exception,)
    max_retries = 0  # Don't retry training jobs
    acks_late = True


@celery_app.task(base=TrainingTask, bind=True, name="app.workers.training_tasks.run_training")
def run_training(self, job_id: str):
    """
    Execute a training job. This runs in a Celery worker process.

    Flow:
    1. Load job config from MongoDB
    2. Load dataset
    3. Create framework trainer
    4. Train with progress callbacks → updates MongoDB in real-time
    5. Save model artifact
    6. Update final metrics and status
    """
    db = get_sync_db()
    job = db.training_jobs.find_one({"_id": __import__("bson").ObjectId(job_id)})
    if not job:
        raise ValueError(f"Training job {job_id} not found")

    experiment_id = job["experiment_id"]

    # Update status to running
    now = datetime.now(timezone.utc)
    db.training_jobs.update_one(
        {"_id": __import__("bson").ObjectId(job_id)},
        {"$set": {"status": "running", "started_at": now, "task_id": self.request.id}}
    )
    db.experiments.update_one(
        {"_id": __import__("bson").ObjectId(experiment_id)},
        {"$set": {"status": "running", "started_at": now, "updated_at": now}}
    )

    # Progress callback functions
    def on_metric(key, value, step=None):
        """Store metric in experiment_metrics collection."""
        metric_doc = {
            "experiment_id": experiment_id,
            "key": key,
            "value": value,
            "step": step,
            "timestamp": datetime.now(timezone.utc),
        }
        db.experiment_metrics.insert_one(metric_doc)

    def on_log(message, level="info"):
        """Append log entry to training job."""
        log_entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": level,
            "message": message,
        }
        db.training_jobs.update_one(
            {"_id": __import__("bson").ObjectId(job_id)},
            {"$push": {"logs": log_entry}, "$set": {"updated_at": datetime.now(timezone.utc)}}
        )

    def on_progress(progress, current_epoch=0, total_epochs=0):
        """Update training progress percentage."""
        db.training_jobs.update_one(
            {"_id": __import__("bson").ObjectId(job_id)},
            {"$set": {
                "progress": progress,
                "current_epoch": current_epoch,
                "total_epochs": total_epochs,
                "updated_at": datetime.now(timezone.utc),
            }}
        )

    from app.ml.frameworks.base import TrainingCallback
    callback = TrainingCallback(on_metric=on_metric, on_log=on_log, on_progress=on_progress)

    try:
        # Load dataset
        from app.ml.frameworks.base import load_dataset
        callback.log(f"📂 Loading dataset: {job['dataset'].get('name', 'iris')}")
        X_train, X_test, y_train, y_test, feature_names, is_classification = load_dataset(job["dataset"])
        callback.log(f"✅ Dataset loaded: {X_train.shape[0]} train, {X_test.shape[0]} test, {len(feature_names)} features")

        # Create trainer — check task_type first for clustering
        framework = job["framework"]
        algorithm = job["algorithm"]
        hyperparameters = job.get("hyperparameters", {})
        task_type = job.get("task_type", "classification")

        # Clustering algorithms use a dedicated trainer regardless of framework
        CLUSTERING_ALGOS = {"kmeans", "dbscan", "agglomerative", "gaussian_mixture", "spectral", "birch"}

        if algorithm in CLUSTERING_ALGOS or task_type == "clustering":
            from app.ml.frameworks.clustering_trainer import ClusteringTrainer
            trainer = ClusteringTrainer(algorithm, hyperparameters)
        elif framework == "sklearn":
            from app.ml.frameworks.sklearn_trainer import SklearnTrainer
            trainer = SklearnTrainer(algorithm, hyperparameters)
        elif framework == "pytorch":
            from app.ml.frameworks.pytorch_trainer import PyTorchTrainer
            trainer = PyTorchTrainer(algorithm, hyperparameters)
        elif framework == "tensorflow":
            from app.ml.frameworks.tensorflow_trainer import TensorFlowTrainer
            trainer = TensorFlowTrainer(algorithm, hyperparameters)
        else:
            raise ValueError(f"Unsupported framework: {framework}")

        # Train
        metrics = trainer.train(X_train, y_train, X_test, y_test, callback)

        # Save model to temp file
        model_path = None
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                save_path = os.path.join(tmpdir, f"model_{job_id}")
                actual_path = trainer.save_model(save_path)

                if os.path.exists(actual_path):
                    # Upload to MinIO
                    from app.core.storage import upload_file as s3_upload
                    storage_key = f"models/training/{job_id}/{os.path.basename(actual_path)}"

                    with open(actual_path, "rb") as f:
                        s3_upload(storage_key, f)
                    model_path = storage_key
                    callback.log(f"💾 Model saved: {storage_key}")
        except Exception as e:
            callback.log(f"⚠️ Model save skipped: {str(e)}", "warning")

        # Update job as completed
        end_time = datetime.now(timezone.utc)
        duration = (end_time - now).total_seconds()

        db.training_jobs.update_one(
            {"_id": __import__("bson").ObjectId(job_id)},
            {"$set": {
                "status": "completed",
                "progress": 100,
                "metrics": metrics,
                "model_path": model_path,
                "completed_at": end_time,
                "duration": duration,
                "updated_at": end_time,
            }}
        )

        # Update experiment
        db.experiments.update_one(
            {"_id": __import__("bson").ObjectId(experiment_id)},
            {"$set": {
                "status": "completed",
                "ended_at": end_time,
                "duration": duration,
                "updated_at": end_time,
            }}
        )

        callback.log(f"🎉 Training completed! Duration: {duration:.1f}s")
        return {"job_id": job_id, "status": "completed", "metrics": metrics}

    except Exception as e:
        error_msg = str(e)
        callback.log(f"❌ Training failed: {error_msg}", "error")

        end_time = datetime.now(timezone.utc)
        duration = (end_time - now).total_seconds()

        db.training_jobs.update_one(
            {"_id": __import__("bson").ObjectId(job_id)},
            {"$set": {
                "status": "failed",
                "error_message": error_msg,
                "completed_at": end_time,
                "duration": duration,
                "updated_at": end_time,
            }}
        )

        db.experiments.update_one(
            {"_id": __import__("bson").ObjectId(experiment_id)},
            {"$set": {
                "status": "failed",
                "ended_at": end_time,
                "duration": duration,
                "updated_at": end_time,
            }}
        )

        raise
