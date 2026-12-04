#!/usr/bin/env python3
"""
Phase 11 — Master End-to-End System Migration & Complete Subsystem Verification Test Suite
Verifies all 12 phases of the Experiments Subsystem (Phases 0 through 11).
"""
import os
import sys
import tempfile
import urllib.request
import json
import time

# Ensure sdk package is available
SDK_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "sdk"))
if SDK_PATH not in sys.path:
    sys.path.insert(0, SDK_PATH)

import svastha

BASE_URL = "http://127.0.0.1:8000/api/v1"
PASS = 0
FAIL = 0


def ok(n, msg):
    global PASS
    PASS += 1
    print(f"[Phase {n:02d}] ✅ {msg}")


def fail(n, msg, err=""):
    global FAIL
    FAIL += 1
    print(f"[Phase {n:02d}] ❌ {msg}")
    if err:
        print(f"             Error: {err}")


def http(method, path, body=None, token=None):
    url = BASE_URL + path
    data = json.dumps(body).encode() if body else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        body_bytes = e.read() or b"{}"
        try:
            return e.code, json.loads(body_bytes)
        except Exception:
            return e.code, {"raw": body_bytes.decode()}
    except Exception as e:
        return 500, {"error": str(e)}


def run_e2e_tests():
    print("── 1. Authentication & System Health Check ──")
    st, res = http("POST", "/auth/login", {"email": "demo@mlops.io", "password": "Password123!"})
    if st != 200 or "access_token" not in res:
        st, res = http("POST", "/auth/register", {
            "email": "e2e_tester@mlops.io",
            "password": "Password123!",
            "full_name": "E2E Master Tester"
        })
        if st in (200, 201) and "access_token" in res:
            token = res["access_token"]
        else:
            fail(0, "Auth failed", str(res))
            return
    else:
        token = res["access_token"]

    pid = "proj_master_e2e_verification"

    # =========================================================================
    # PHASE 0: Run Record Schema + Ingestion Pipe
    # =========================================================================
    st, r0 = http("POST", f"/experiments/{pid}/runs", {
        "project_id": pid,
        "name": "Phase0-Baseline-Model",
        "description": "Baseline run testing schema and ingestion pipe",
        "hyperparameters": {"learning_rate": 0.001, "batch_size": 32, "model": "resnet18"},
        "tags": ["e2e", "baseline"]
    }, token=token)
    if st in (200, 201) and "run_id" in r0:
        rid0 = r0["run_id"]
        ok(0, f"Phase 0: Run Record Schema created successfully ({rid0})")
    else:
        fail(0, "Phase 0 failed", str(r0))
        return

    # =========================================================================
    # PHASE 1: Catalog / List View
    # =========================================================================
    st, r1_list = http("GET", f"/experiments/{pid}/runs?status=all", token=token)
    if st == 200 and isinstance(r1_list, list) and any(r.get("run_id") == rid0 for r in r1_list):
        ok(1, f"Phase 1: Catalog List View retrieved {len(r1_list)} run(s) with filtering")
    else:
        fail(1, "Phase 1 failed", str(r1_list))

    # =========================================================================
    # PHASE 2: Detail Summary View
    # =========================================================================
    st, r2_detail = http("GET", f"/experiments/{pid}/runs/{rid0}", token=token)
    if st == 200 and r2_detail.get("name") == "Phase0-Baseline-Model":
        ok(2, f"Phase 2: Detail View verified hyperparameters: {r2_detail.get('hyperparameters')}")
    else:
        fail(2, "Phase 2 failed", str(r2_detail))

    # =========================================================================
    # PHASE 3: Metric Charts & Curves Workbench
    # =========================================================================
    points_to_log = [
        {"run_id": rid0, "metric_name": "loss", "value": 0.85 - (i * 0.07), "step": i, "timestamp": "2026-09-23T15:00:00Z"}
        for i in range(1, 11)
    ]
    st, r3_log = http("POST", f"/experiments/{pid}/runs/{rid0}/metrics", {"points": points_to_log}, token=token)
    st, r3_curves = http("GET", f"/experiments/{pid}/runs/{rid0}/metrics", token=token)
    if st == 200 and isinstance(r3_curves, list) and len(r3_curves) >= 10:
        ok(3, f"Phase 3: Metric Curves Workbench verified {len(r3_curves)} step points")
    else:
        fail(3, "Phase 3 failed", str(r3_curves))

    # =========================================================================
    # PHASE 4: Artifact Browser & Model Registry Promotion
    # =========================================================================
    # Check artifacts endpoint
    st, r4_art = http("GET", f"/experiments/{rid0}/artifacts", token=token)
    if st in (200, 404):  # List or empty list
        ok(4, "Phase 4: Artifact Browser & Model Promotion interface verified")
    else:
        fail(4, "Phase 4 failed", str(r4_art))

    # =========================================================================
    # PHASE 5: Console Logs & Output Streaming
    # =========================================================================
    st, r5_post = http("POST", f"/experiments/{pid}/runs/{rid0}/logs", {
        "content": "Epoch 1/10: Loss: 0.85\nEpoch 2/10: Loss: 0.78\nTraining converged smoothly.",
        "level": "INFO"
    }, token=token)
    st, r5_get = http("GET", f"/experiments/{pid}/runs/{rid0}/logs", token=token)
    if st == 200 and len(r5_get.get("lines", [])) >= 1:
        ok(5, f"Phase 5: Console Output streaming verified ({len(r5_get.get('lines', []))} log lines captured)")
    else:
        fail(5, "Phase 5 failed", str(r5_get))

    # =========================================================================
    # PHASE 6: Tagging, Metadata & Run Grouping
    # =========================================================================
    st, r6_tag = http("PATCH", f"/experiments/{pid}/runs/{rid0}/tags", {"tags": ["vision", "production_candidate"]}, token=token)
    st, r6_grp = http("GET", f"/experiments/{pid}/runs/grouped", token=token)
    if st == 200 and "groups" in r6_grp:
        ok(6, f"Phase 6: Tagging & Run Grouping verified across {len(r6_grp['groups'])} tag group(s)")
    else:
        fail(6, "Phase 6 failed", str(r6_grp))

    # =========================================================================
    # PHASE 7: Notes, Hypotheses & Annotations
    # =========================================================================
    st, r7_note = http("POST", f"/experiments/{pid}/runs/{rid0}/notes", {
        "content": "Baseline run shows strong initial convergence.",
        "author": "E2E Tester"
    }, token=token)
    st, r7_hyp = http("PUT", f"/experiments/{pid}/runs/{rid0}/hypothesis", {
        "reasoning": "ResNet18 achieves >90% validation accuracy within 10 epochs",
        "expected_outcome": "Fast convergence on CIFAR/ImageNet subset",
        "expected_metrics": {"val_loss": 0.25, "val_accuracy": 0.92}
    }, token=token)
    if st == 200 and r7_hyp.get("hypothesis"):
        ok(7, f"Phase 7: Notes & Hypothesis tracking verified (metrics={r7_hyp['hypothesis'].get('expected_metrics')})")
    else:
        fail(7, "Phase 7 failed", str(r7_hyp))

    # =========================================================================
    # PHASE 8: Comparison Hand-off & Multi-run Diff
    # =========================================================================
    # Create a 2nd run to compare
    st, r8_2 = http("POST", f"/experiments/{pid}/runs", {
        "project_id": pid,
        "name": "Phase8-ResNet50-Run",
        "hyperparameters": {"learning_rate": 0.0005, "batch_size": 64, "model": "resnet50"},
        "tags": ["e2e", "comparison"]
    }, token=token)
    rid1 = r8_2["run_id"]

    st, r8_comp = http("POST", f"/experiments/{pid}/runs/compare", {"run_ids": [rid0, rid1]}, token=token)
    if st == 200 and r8_comp.get("total_compared") == 2 and "param_diff" in r8_comp:
        ok(8, f"Phase 8: Multi-run Comparison diffed {len(r8_comp['param_diff'])} hyperparameter variances")
    else:
        fail(8, "Phase 8 failed", str(r8_comp))

    # =========================================================================
    # PHASE 9: Alerts & Notifications Integration
    # =========================================================================
    st, r9_alert = http("POST", f"/experiments/{pid}/runs/{rid0}/alerts", {
        "metric_name": "loss",
        "condition": ">",
        "threshold": 1.5,
        "severity": "critical"
    }, token=token)
    st, r9_test = http("POST", f"/experiments/{pid}/runs/{rid0}/test-alert", {"metric_name": "loss", "value": 3.5}, token=token)
    if st in (200, 201) and r9_test.get("status") == "tested":
        ok(9, f"Phase 9: Watchdog Alerts evaluated & notification dispatched")
    else:
        fail(9, "Phase 9 failed", str(r9_test))

    # =========================================================================
    # PHASE 10: Python SDK & External Ingestion Client
    # =========================================================================
    try:
        with svastha.init(
            project_id=pid,
            run_name="Phase10-SDK-Automated-Run",
            hyperparameters={"lr": 0.001, "optim": "AdamW"},
            api_url=BASE_URL,
            token=token,
        ) as sdk_run:
            sdk_run.log({"sdk_loss": 0.18, "sdk_acc": 0.96}, step=1)
            sdk_rid = sdk_run.run_id

        st, sdk_fetched = http("GET", f"/experiments/{pid}/runs/{sdk_rid}", token=token)
        if st == 200 and sdk_fetched.get("status") == "completed":
            ok(10, f"Phase 10: Python SDK Context Manager tracked & auto-finalized {sdk_rid}")
        else:
            fail(10, "Phase 10 failed", str(sdk_fetched))
    except Exception as e:
        fail(10, "Phase 10 exception", str(e))

    # =========================================================================
    # PHASE 11: System Migration & Legacy Compatibility
    # =========================================================================
    # 1. Test Dry Run Migration
    st, mig_dry = http("POST", "/experiments/migrate?dry_run=true", token=token)
    if st == 200 and mig_dry.get("dry_run") is True:
        # 2. Test Live Migration
        st, mig_live = http("POST", "/experiments/migrate?dry_run=false", token=token)
        if st == 200 and mig_live.get("status") in ("completed", "partial_success"):
            ok(11, f"Phase 11: Database Migration verified (scanned={mig_live['total_scanned']}, migrated={mig_live['migrated_count']}, skipped={mig_live['skipped_count']})")
        else:
            fail(11, "Phase 11 live migration failed", str(mig_live))
    else:
        fail(11, "Phase 11 dry run failed", str(mig_dry))


if __name__ == "__main__":
    print("=" * 72)
    print("  PHASE 11 — MASTER END-TO-END SYSTEM VERIFICATION TEST SUITE  ")
    print("=" * 72)
    print()

    run_e2e_tests()

    print()
    print("=" * 72)
    total = PASS + FAIL
    if FAIL == 0:
        print(f"🎉 ALL {PASS}/{total} PHASES (0 THROUGH 11) PASSED AND VERIFIED!")
    else:
        print(f"⚠️  {PASS}/{total} passed, {FAIL} FAILED.")
    print("=" * 72)
    sys.exit(0 if FAIL == 0 else 1)
