from celery import Celery
from app.core.config import settings

celery_app = Celery(
    "mlops_workers",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
)

celery_app.conf.update(
    # Task settings
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,

    # Worker settings
    worker_prefetch_multiplier=1,       # Don't over-fetch long training jobs
    task_acks_late=True,                # Re-queue if worker crashes
    task_reject_on_worker_lost=True,
    worker_max_tasks_per_child=50,      # Restart workers to prevent memory leaks

    # Result backend settings
    result_expires=86400,               # 24 hours

    # Task routing
    task_routes={
        "app.workers.training_tasks.*": {"queue": "training"},
    },

    # Task autodiscovery
    imports=["app.workers.training_tasks"],
)
