from fastapi import APIRouter
from app.core.database import get_database, get_redis

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check():
    """Check health of all connected services."""
    services = {}

    # Check MongoDB
    try:
        db = get_database()
        await db.command("ping")
        services["mongodb"] = "healthy"
    except Exception:
        services["mongodb"] = "unhealthy"

    # Check Redis
    try:
        redis = get_redis()
        await redis.ping()
        services["redis"] = "healthy"
    except Exception:
        services["redis"] = "unhealthy"

    # Check MinIO
    try:
        from app.core.storage import get_storage_client
        client = get_storage_client()
        client.list_buckets()
        services["minio"] = "healthy"
    except Exception:
        services["minio"] = "unhealthy"

    overall = "healthy" if all(s == "healthy" for s in services.values()) else "degraded"

    return {"status": overall, "services": services}
