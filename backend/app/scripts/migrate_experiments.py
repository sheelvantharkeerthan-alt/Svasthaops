#!/usr/bin/env python3
"""
SvasthaOps Database Migration CLI Script — Normalizes Legacy Experiment Runs
"""
import sys
import os
import asyncio
import argparse

# Add backend directory to sys.path
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.core.database import connect_db
from app.services.experiment_migration_service import ExperimentMigrationService


async def run_migration(dry_run: bool = False, verbose: bool = False):
    print("=" * 65)
    print("      SvasthaOps Experiment Database Migration Utility")
    print("=" * 65)
    print(f"Mode: {'DRY RUN (Simulation)' if dry_run else 'LIVE MIGRATION'}")
    print("Connecting to MongoDB...")
    await connect_db()

    print("Running migration scan...")
    result = await ExperimentMigrationService.migrate_legacy_runs(dry_run=dry_run)

    print("\n--- Migration Summary ---")
    print(f"Total Records Scanned: {result['total_scanned']}")
    print(f"Records Migrated:      {result['migrated_count']}")
    print(f"Records Skipped:       {result['skipped_count']}")
    print(f"Errors Encountered:    {len(result['errors'])}")

    if result['errors'] and verbose:
        print("\nErrors Detail:")
        for err in result['errors']:
            print(f"  - {err}")

    print("=" * 65)
    if not result['errors']:
        print("✅ Migration completed successfully!")
    else:
        print("⚠️ Migration finished with errors.")
    return result


def main():
    parser = argparse.ArgumentParser(description="Migrate legacy experiment records to modern Phase 0-10 format")
    parser.add_argument("--dry-run", action="store_true", help="Simulate migration without modifying documents")
    parser.add_argument("--verbose", "-v", action="store_true", help="Verbose error output")
    args = parser.parse_args()

    asyncio.run(run_migration(dry_run=args.dry_run, verbose=args.verbose))


if __name__ == "__main__":
    main()
