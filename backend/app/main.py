from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from app.core.database import connect_db, close_db
from app.core.storage import ensure_bucket_exists
from app.api.routes import auth, projects, experiments, models, upload, health, training, workspace, deployments, playground, monitoring, drift, retraining, notifications, analytics


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifecycle: startup and shutdown events."""
    # Startup
    print("🚀 Starting MLOps Platform API...")
    await connect_db()
    try:
        ensure_bucket_exists()
    except Exception as e:
        print(f"⚠️ MinIO not available: {e}")
    print("✅ MLOps Platform API ready!")
    yield
    # Shutdown
    await close_db()
    print("👋 MLOps Platform API shut down")


app = FastAPI(
    title="MLOps Platform API",
    description="End-to-End MLOps Platform — Model Management, Experiment Tracking, Deployment & Monitoring",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS - allow all origins for development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router, prefix="/api/v1")
app.include_router(projects.router, prefix="/api/v1")
app.include_router(experiments.router, prefix="/api/v1")
app.include_router(models.router, prefix="/api/v1")
app.include_router(upload.router, prefix="/api/v1")
app.include_router(health.router, prefix="/api/v1")
app.include_router(training.router, prefix="/api/v1")
app.include_router(workspace.router, prefix="/api/v1")
app.include_router(deployments.router, prefix="/api/v1")
app.include_router(playground.router, prefix="/api/v1")
app.include_router(monitoring.router, prefix="/api/v1")
app.include_router(drift.router, prefix="/api/v1")
app.include_router(retraining.router, prefix="/api/v1")
app.include_router(notifications.router, prefix="/api/v1")
app.include_router(analytics.router, prefix="/api/v1")


@app.get("/", include_in_schema=False)
async def root():
    """Redirect root to API docs."""
    from fastapi.responses import RedirectResponse
    return RedirectResponse(url="/docs")


@app.get("/health", include_in_schema=False)
async def health_check_root():
    """Quick top-level health check endpoint."""
    return {"status": "ok", "service": "svasthaops-api"}
