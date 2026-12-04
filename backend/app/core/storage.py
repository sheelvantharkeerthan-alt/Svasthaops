import boto3
from botocore.exceptions import ClientError
from botocore.config import Config as BotoConfig
from app.core.config import settings
from typing import BinaryIO
import io

_s3_client = None


def get_storage_client():
    """Get or create the S3/MinIO client."""
    global _s3_client
    if _s3_client is None:
        _s3_client = boto3.client(
            "s3",
            endpoint_url=f"{'https' if settings.MINIO_USE_SSL else 'http'}://{settings.MINIO_ENDPOINT}",
            aws_access_key_id=settings.MINIO_ACCESS_KEY,
            aws_secret_access_key=settings.MINIO_SECRET_KEY,
            config=BotoConfig(signature_version="s3v4"),
            region_name="us-east-1",
        )
    return _s3_client


def ensure_bucket_exists():
    """Create the default bucket if it doesn't exist."""
    client = get_storage_client()
    try:
        client.head_bucket(Bucket=settings.MINIO_BUCKET)
    except ClientError:
        try:
            client.create_bucket(Bucket=settings.MINIO_BUCKET)
            print(f"✅ Created bucket: {settings.MINIO_BUCKET}")
        except ClientError as e:
            print(f"⚠️ Could not create bucket: {e}")


def upload_file(key: str, file_data: BinaryIO, content_type: str = "application/octet-stream") -> dict:
    """Upload a file to MinIO/S3."""
    client = get_storage_client()
    file_data.seek(0, 2)
    file_size = file_data.tell()
    file_data.seek(0)

    client.upload_fileobj(
        file_data,
        settings.MINIO_BUCKET,
        key,
        ExtraArgs={"ContentType": content_type},
    )
    return {"key": key, "size": file_size, "bucket": settings.MINIO_BUCKET}


def download_file(key: str) -> bytes:
    """Download a file from MinIO/S3."""
    client = get_storage_client()
    try:
        response = client.get_object(Bucket=settings.MINIO_BUCKET, Key=key)
        return response["Body"].read()
    except ClientError as e:
        raise FileNotFoundError(f"File not found: {key}") from e


def delete_file(key: str):
    """Delete a file from MinIO/S3."""
    client = get_storage_client()
    try:
        client.delete_object(Bucket=settings.MINIO_BUCKET, Key=key)
    except ClientError:
        pass


def get_file_url(key: str, expires_in: int = 3600) -> str:
    """Generate a presigned URL for file download."""
    client = get_storage_client()
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.MINIO_BUCKET, "Key": key},
        ExpiresIn=expires_in,
    )
