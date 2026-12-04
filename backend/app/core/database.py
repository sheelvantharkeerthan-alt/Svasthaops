import os
import json
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from redis import asyncio as aioredis
from app.core.config import settings
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
from bson import ObjectId

# Global references
_mongo_client: Optional[AsyncIOMotorClient] = None
_database: Optional[AsyncIOMotorDatabase] = None
_redis_client: Optional[aioredis.Redis] = None
_is_mock_mongo: bool = False

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(__file__)))), "data")
DB_STORE_PATH = os.path.join(DATA_DIR, "db_store.json")
PERSISTED_COLLECTIONS = [
    "users", "projects", "experiments", "experiment_runs", "experiment_metrics",
    "models", "model_versions", "model_activity", "deployments",
    "training_jobs", "training_runs", "training_experiments", "retraining_jobs", "retraining_policies",
    "workspaces", "workspace_comments", "audit_logs", "predictions",
    "monitoring_alerts", "notifications", "notification_settings", "artifacts", "datasets"
]


def _serialize_doc(doc: dict) -> dict:
    res = {}
    for k, v in doc.items():
        res[k] = _serialize_val(v)
    return res


def _serialize_val(v: Any) -> Any:
    if isinstance(v, ObjectId):
        return {"$oid": str(v)}
    elif isinstance(v, datetime):
        return {"$date": v.isoformat()}
    elif isinstance(v, dict):
        return _serialize_doc(v)
    elif isinstance(v, list):
        return [_serialize_val(i) for i in v]
    return v


def _deserialize_doc(doc: dict) -> dict:
    res = {}
    for k, v in doc.items():
        res[k] = _deserialize_val(v)
    return res


def _deserialize_val(v: Any) -> Any:
    if isinstance(v, dict):
        if "$oid" in v and len(v) == 1:
            try:
                return ObjectId(v["$oid"])
            except Exception:
                return v["$oid"]
        elif "$date" in v and len(v) == 1:
            try:
                return datetime.fromisoformat(v["$date"])
            except Exception:
                return v["$date"]
        return _deserialize_doc(v)
    elif isinstance(v, list):
        return [_deserialize_val(i) for i in v]
    return v


async def save_db_state():
    """Serialize in-memory MongoDB collections to data/db_store.json."""
    global _database, _is_mock_mongo
    if _database is None:
        return
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        dump_data = {}
        for coll_name in PERSISTED_COLLECTIONS:
            coll = _database[coll_name]
            docs = await coll.find({}).to_list(1000)
            dump_data[coll_name] = [_serialize_doc(d) for d in docs]

        temp_path = DB_STORE_PATH + ".tmp"
        with open(temp_path, "w", encoding="utf-8") as f:
            json.dump(dump_data, f, indent=2)
        os.replace(temp_path, DB_STORE_PATH)
    except Exception as e:
        print(f"⚠️ Notice saving database state: {e}")


async def restore_db_state(database):
    """Restore collections from data/db_store.json into embedded database."""
    if not os.path.exists(DB_STORE_PATH):
        return
    try:
        with open(DB_STORE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        for coll_name, docs in data.items():
            if docs:
                coll = database[coll_name]
                deserialized_docs = [_deserialize_doc(d) for d in docs]
                await coll.delete_many({})
                await coll.insert_many(deserialized_docs)

        # Integrity cleanup: prune orphaned records referencing non-existent projects
        projects = await database.projects.find({}).to_list(1000)
        valid_project_ids = set()
        for p in projects:
            if "_id" in p:
                valid_project_ids.add(str(p["_id"]))
            if "id" in p:
                valid_project_ids.add(str(p["id"]))

        orphaned_collections = [
            "experiments", "experiment_runs", "experiment_metrics",
            "workspaces", "models", "model_versions", "deployments", "checkpoints"
        ]
        for coll_name in orphaned_collections:
            if coll_name in PERSISTED_COLLECTIONS:
                coll = database[coll_name]
                all_docs = await coll.find({}).to_list(2000)
                orphans = [
                    d["_id"] for d in all_docs
                    if d.get("project_id") and str(d.get("project_id")) not in valid_project_ids
                ]
                if orphans:
                    await coll.delete_many({"_id": {"$in": orphans}})
                    print(f"🧹 Pruned {len(orphans)} orphaned documents from {coll_name}")

        print("💾 Restored persisted database state from disk!")
    except Exception as e:
        print(f"⚠️ Notice restoring database state: {e}")


async def connect_db():
    """Initialize database connections on startup with resilient in-memory fallback."""
    global _mongo_client, _database, _redis_client, _is_mock_mongo

    # MongoDB
    try:
        _mongo_client = AsyncIOMotorClient(
            settings.MONGODB_URL,
            serverSelectionTimeoutMS=1500,
        )
        # Ping to check connectivity
        await _mongo_client.admin.command('ping')
        _database = _mongo_client[settings.DATABASE_NAME]
        _is_mock_mongo = False
        print("✅ Connected to MongoDB server")
    except Exception as e:
        print(f"⚠️ External MongoDB not detected ({e}). Initializing embedded in-memory MongoDB...")
        from mongomock_motor import AsyncMongoMockClient
        _mongo_client = AsyncMongoMockClient()
        _database = _mongo_client[settings.DATABASE_NAME]
        _is_mock_mongo = True
        print("✅ In-memory embedded MongoDB initialized!")
        await restore_db_state(_database)

    # Create indexes
    try:
        await _database.users.create_index("email", unique=True)
        await _database.projects.create_index("owner_id")
        await _database.experiments.create_index("project_id")
        await _database.models.create_index("project_id")
        await _database.model_versions.create_index("model_id")
        await _database.predictions.create_index([("deployment_id", 1), ("timestamp", -1)])
    except Exception as e:
        print(f"Index notice: {e}")

    # Seed demo user if no users exist
    try:
        from app.core.security import hash_password
        existing_demo = await _database.users.find_one({"email": "demo@mlops.io"})
        if not existing_demo:
            await _database.users.insert_one({
                "email": "demo@mlops.io",
                "password_hash": hash_password("Password123!"),
                "full_name": "Demo Engineer",
                "role": "engineer",
                "created_at": datetime.now(timezone.utc),
            })
            print("✅ Pre-seeded demo account (demo@mlops.io / Password123!)")
            if _is_mock_mongo:
                await save_db_state()
    except Exception as e:
        print(f"Demo user seed notice: {e}")

    # Redis
    try:
        _redis_client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
        print("✅ Connected to Redis")
    except Exception as e:
        print(f"⚠️ Redis connection notice: {e}")


async def close_db():
    """Close database connections on shutdown."""
    global _mongo_client, _redis_client, _is_mock_mongo

    if _is_mock_mongo:
        await save_db_state()

    if _mongo_client:
        _mongo_client.close()
    if _redis_client:
        await _redis_client.close()

    print("🔌 Disconnected from databases")


def get_database() -> AsyncIOMotorDatabase:
    """Get the MongoDB database instance."""
    if _database is None:
        raise RuntimeError("Database not initialized. Call connect_db() first.")
    return _database


def get_redis() -> aioredis.Redis:
    """Get the Redis client instance."""
    if _redis_client is None:
        raise RuntimeError("Redis not initialized. Call connect_db() first.")
    return _redis_client
