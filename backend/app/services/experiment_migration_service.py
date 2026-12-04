"""
SvasthaOps Migration Engine — Idempotent Migration for Legacy Experiment Records
"""
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from app.core.database import get_database

logger = logging.getLogger(__name__)


class ExperimentMigrationService:
    """
    Safely migrates legacy experiment records to modern Phase 0–10 schema.
    Idempotent and non-destructive.
    """

    @staticmethod
    async def migrate_legacy_runs(dry_run: bool = False) -> Dict[str, Any]:
        """
        Scan all collections containing experiment runs, normalize attributes,
        and backfill missing Phase 0–10 fields.
        """
        db = get_database()
        now = datetime.now(timezone.utc)

        scanned = 0
        migrated = 0
        skipped = 0
        errors = []

        # 1. Check `experiment_runs` collection for un-normalized records
        cursor = db.experiment_runs.find({})
        async for doc in cursor:
            scanned += 1
            doc_id = str(doc.get("_id"))
            run_id = doc.get("run_id") or doc.get("id") or f"run_migrated_{doc_id}"

            # Check if record requires migration
            needs_update = False
            update_fields: Dict[str, Any] = {}

            if not doc.get("run_id"):
                update_fields["run_id"] = run_id
                needs_update = True

            if not doc.get("id"):
                update_fields["id"] = run_id
                needs_update = True

            # Normalize params -> hyperparameters
            if "hyperparameters" not in doc:
                params = doc.get("params") or {}
                update_fields["hyperparameters"] = params
                needs_update = True

            # Normalize metrics -> metrics_summary
            if "metrics_summary" not in doc:
                metrics = doc.get("metrics") or {}
                update_fields["metrics_summary"] = metrics
                needs_update = True

            # Ensure tags is a list
            if "tags" not in doc or not isinstance(doc.get("tags"), list):
                update_fields["tags"] = list(doc.get("tags") or [])
                needs_update = True

            # Ensure environment_snapshot exists
            if not doc.get("environment_snapshot"):
                update_fields["environment_snapshot"] = {
                    "compute_tier": doc.get("compute_tier", "cpu_small"),
                    "python_version": "3.11",
                    "packages": [],
                }
                needs_update = True

            # Ensure status exists
            if not doc.get("status"):
                update_fields["status"] = "completed"
                needs_update = True

            # Ensure alert_rules and alert_incidents exist
            if "alert_rules" not in doc:
                update_fields["alert_rules"] = []
                needs_update = True
            if "alert_incidents" not in doc:
                update_fields["alert_incidents"] = []
                needs_update = True

            # Ensure source exists
            if not doc.get("source"):
                update_fields["source"] = "migrated_legacy"
                needs_update = True

            if needs_update:
                if not dry_run:
                    try:
                        update_fields["updated_at"] = now
                        await db.experiment_runs.update_one(
                            {"_id": doc["_id"]},
                            {"$set": update_fields}
                        )
                        migrated += 1
                    except Exception as e:
                        errors.append(f"Failed to update {doc_id}: {str(e)}")
                else:
                    migrated += 1
            else:
                skipped += 1

        # 2. Check legacy `training_experiments` collection if present
        try:
            legacy_cursor = db.training_experiments.find({})
            async for l_doc in legacy_cursor:
                scanned += 1
                l_id = str(l_doc.get("_id"))
                l_run_id = l_doc.get("run_id") or l_doc.get("experiment_id") or f"run_leg_{l_id}"

                # Check if already in experiment_runs
                existing = await db.experiment_runs.find_one({"run_id": l_run_id})
                if not existing:
                    # Construct modern record
                    new_rec = {
                        "id": l_run_id,
                        "run_id": l_run_id,
                        "project_id": l_doc.get("project_id", "default_project"),
                        "name": l_doc.get("name") or f"Legacy Experiment {l_id[:6]}",
                        "description": l_doc.get("description", "Migrated legacy training run"),
                        "status": l_doc.get("status", "completed"),
                        "entry_point": l_doc.get("entry_point", "train.py"),
                        "hyperparameters": l_doc.get("params") or l_doc.get("hyperparameters") or {},
                        "metrics_summary": l_doc.get("metrics") or l_doc.get("metrics_summary") or {},
                        "artifacts": l_doc.get("artifacts", []),
                        "tags": list(l_doc.get("tags") or ["legacy_migrated"]),
                        "environment_snapshot": {
                            "compute_tier": l_doc.get("compute_tier", "cpu_small"),
                            "python_version": "3.11",
                            "packages": [],
                        },
                        "alert_rules": [],
                        "alert_incidents": [],
                        "source": "migrated_legacy_training",
                        "created_at": l_doc.get("created_at") or now.isoformat(),
                        "updated_at": now.isoformat(),
                    }
                    if not dry_run:
                        try:
                            await db.experiment_runs.insert_one(new_rec)
                            migrated += 1
                        except Exception as e:
                            errors.append(f"Failed to copy legacy {l_id}: {str(e)}")
                    else:
                        migrated += 1
                else:
                    skipped += 1
        except Exception:
            # Collection may not exist in standard deployments
            pass

        return {
            "dry_run": dry_run,
            "total_scanned": scanned,
            "migrated_count": migrated,
            "skipped_count": skipped,
            "errors": errors,
            "status": "completed" if not errors else "partial_success",
            "timestamp": now.isoformat(),
        }
