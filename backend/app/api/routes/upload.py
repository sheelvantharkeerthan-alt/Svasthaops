from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from app.core.security import get_current_user
from app.core.storage import upload_file, download_file
from app.core.database import get_database
from bson import ObjectId
from datetime import datetime, timezone
import io
import uuid

router = APIRouter(prefix="/upload", tags=["Upload & Artifacts"])


@router.post("/model")
async def upload_model_file(
    file: UploadFile = File(...),
    model_id: str = Form(...),
    version: str = Form(...),
    current_user: dict = Depends(get_current_user),
):
    """Upload a model file to MinIO/S3 storage."""
    db = get_database()

    # Verify model exists
    try:
        model = await db.models.find_one({"_id": ObjectId(model_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid model ID")

    if not model:
        raise HTTPException(status_code=404, detail="Model not found")

    # Generate storage key
    file_ext = file.filename.split(".")[-1] if "." in file.filename else "bin"
    storage_key = f"models/{model_id}/{version}/{uuid.uuid4().hex}.{file_ext}"

    # Read file content
    content = await file.read()
    file_obj = io.BytesIO(content)
    file_size = len(content)

    # Upload to MinIO
    try:
        upload_file(storage_key, file_obj, file.content_type or "application/octet-stream")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")

    # Update model version with file info
    await db.model_versions.update_one(
        {"model_id": model_id, "version": version},
        {"$set": {
            "file_path": storage_key,
            "file_size": file_size,
            "updated_at": datetime.now(timezone.utc),
        }},
    )

    return {
        "file_path": storage_key,
        "file_size": file_size,
        "message": "Model file uploaded successfully",
    }


@router.post("/artifact")
async def upload_artifact(
    file: UploadFile = File(...),
    experiment_id: str = Form(...),
    current_user: dict = Depends(get_current_user),
):
    """Upload an artifact file for an experiment."""
    db = get_database()

    # Verify experiment exists
    try:
        exp = await db.experiments.find_one({"_id": ObjectId(experiment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid experiment ID")

    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found")

    # Generate storage key
    file_ext = file.filename.split(".")[-1] if "." in file.filename else "bin"
    storage_key = f"artifacts/{experiment_id}/{uuid.uuid4().hex}_{file.filename}"

    # Read and upload
    content = await file.read()
    file_obj = io.BytesIO(content)
    file_size = len(content)

    try:
        upload_file(storage_key, file_obj, file.content_type or "application/octet-stream")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")

    # Store artifact reference
    artifact_doc = {
        "experiment_id": experiment_id,
        "file_name": file.filename,
        "file_path": storage_key,
        "file_size": file_size,
        "content_type": file.content_type,
        "uploaded_at": datetime.now(timezone.utc),
        "uploaded_by": current_user["id"],
    }
    await db.artifacts.insert_one(artifact_doc)

    return {
        "file_path": storage_key,
        "file_size": file_size,
        "message": "Artifact uploaded successfully",
    }


@router.get("/download/{file_path:path}")
async def download_artifact(file_path: str, current_user: dict = Depends(get_current_user)):
    """Download a file from storage."""
    try:
        content = download_file(file_path)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="File not found")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Download failed: {str(e)}")

    # Determine content type from extension
    ext = file_path.split(".")[-1].lower()
    content_types = {
        "pkl": "application/octet-stream",
        "joblib": "application/octet-stream",
        "h5": "application/octet-stream",
        "pt": "application/octet-stream",
        "pth": "application/octet-stream",
        "onnx": "application/octet-stream",
        "json": "application/json",
        "csv": "text/csv",
        "txt": "text/plain",
        "png": "image/png",
        "jpg": "image/jpeg",
        "pdf": "application/pdf",
    }
    content_type = content_types.get(ext, "application/octet-stream")

    filename = file_path.split("/")[-1]
    return StreamingResponse(
        io.BytesIO(content),
        media_type=content_type,
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
