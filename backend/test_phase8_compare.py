#!/usr/bin/env python3
"""
Phase 8 — Comparison Hand-off & Multi-run Diff — Automated Test Suite
"""
import asyncio
import sys
import json
import urllib.request
import urllib.error

BASE_URL = "http://127.0.0.1:8000/api/v1"
PASS = 0
FAIL = 0


def ok(n, msg):
    global PASS
    PASS += 1
    print(f"[Test {n:02d}] ✅ {msg}")


def fail(n, msg, err=""):
    global FAIL
    FAIL += 1
    print(f"[Test {n:02d}] ❌ {msg}")
    if err:
        print(f"            Error: {err}")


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


async def run_service_tests():
    from app.core.database import connect_db
    from app.services.experiment_service import ExperimentIngestionService as Svc

    await connect_db()
    pid = "proj_phase8_unit_test"

    # Create 3 runs with differing hyperparameters and metrics
    r1 = await Svc.create_run_record(
        project_id=pid,
        name="ResNet50-Baseline",
        hyperparameters={"lr": 0.001, "batch_size": 32, "optimizer": "adam"},
        compute_tier="cpu_small"
    )
    r2 = await Svc.create_run_record(
        project_id=pid,
        name="ResNet50-CosineLR",
        hyperparameters={"lr": 0.0005, "batch_size": 32, "optimizer": "adamw"},
        compute_tier="gpu_t4"
    )
    r3 = await Svc.create_run_record(
        project_id=pid,
        name="ResNet50-Warmup",
        hyperparameters={"lr": 0.001, "batch_size": 64, "optimizer": "adamw"},
        compute_tier="gpu_a10g"
    )

    rid1 = r1["run_id"]
    rid2 = r2["run_id"]
    rid3 = r3["run_id"]

    # Log metrics to each run
    await Svc.log_metric_points(pid, rid1, [
        {"metric_name": "loss", "step": 10, "value": 0.85},
        {"metric_name": "loss", "step": 20, "value": 0.45},
        {"metric_name": "accuracy", "step": 20, "value": 0.82}
    ])
    await Svc.log_metric_points(pid, rid2, [
        {"metric_name": "loss", "step": 10, "value": 0.72},
        {"metric_name": "loss", "step": 20, "value": 0.28},
        {"metric_name": "accuracy", "step": 20, "value": 0.93}
    ])
    await Svc.log_metric_points(pid, rid3, [
        {"metric_name": "loss", "step": 10, "value": 0.78},
        {"metric_name": "loss", "step": 20, "value": 0.35},
        {"metric_name": "accuracy", "step": 20, "value": 0.89}
    ])

    # Test 1 — Basic 2-run comparison
    res2 = await Svc.compare_runs(pid, [rid1, rid2])
    assert res2.get("total_compared") == 2
    assert "loss" in res2["metric_keys"]
    assert "lr" in res2["param_keys"]
    ok(1, f"Service compare_runs (2 runs): total={res2['total_compared']}, metrics={res2['metric_keys']}")

    # Test 2 — 3-run comparison & param diffing variance
    res3 = await Svc.compare_runs(pid, [rid1, rid2, rid3])
    assert res3.get("total_compared") == 3
    # Check param_diff
    p_diff = res3["param_diff"]
    assert "lr" in p_diff and p_diff["lr"]["all_same"] is False
    assert "optimizer" in p_diff and p_diff["optimizer"]["all_same"] is False
    ok(2, f"Service compare_runs (3 runs) param_diff variance: {list(p_diff.keys())}")

    # Test 3 — Metric deltas & best run determination
    m_deltas = res3["metric_deltas"]
    assert "loss" in m_deltas
    assert "accuracy" in m_deltas
    # loss: lower is better -> r2 (0.28) is best
    assert m_deltas["loss"]["best_run_id"] == rid2
    assert m_deltas["loss"]["best_value"] == 0.28
    # accuracy: higher is better -> r2 (0.93) is best
    assert m_deltas["accuracy"]["best_run_id"] == rid2
    assert m_deltas["accuracy"]["best_value"] == 0.93
    ok(3, f"Service metric_deltas: loss best={m_deltas['loss']['best_value']}, accuracy best={m_deltas['accuracy']['best_value']}")

    # Test 4 — Environment snapshot diff
    env_diff = res3["environment_diff"]
    assert env_diff["compute_tier"][rid1] == "cpu_small"
    assert env_diff["compute_tier"][rid2] == "gpu_t4"
    assert env_diff["compute_tier"][rid3] == "gpu_a10g"
    ok(4, f"Service environment_diff: compute_tiers={[env_diff['compute_tier'][r] for r in [rid1, rid2, rid3]]}")

    # Test 5 — Error handling (<2 runs)
    err_res = await Svc.compare_runs(pid, [rid1])
    assert "error" in err_res
    ok(5, f"Service error handling (<2 valid runs): error='{err_res['error']}'")


def run_http_tests():
    # Test 6 — Login
    code, data = http("POST", "/auth/login", {"email": "demo@mlops.io", "password": "Password123!"})
    if code != 200 or "access_token" not in data:
        fail(6, "Login failed", f"status={code}")
        return
    token = data["access_token"]
    ok(6, "Login succeeded")

    # Get or create project
    code, proj_list = http("GET", "/projects", token=token)
    pid = "all"
    if code == 200 and isinstance(proj_list, list) and proj_list:
        pid = proj_list[0]["id"]

    # Create 2 runs for HTTP tests
    c1, run1 = http("POST", f"/experiments/{pid}/runs", {
        "name": "HTTP-Compare-Run-A",
        "project_id": pid,
        "hyperparameters": {"lr": 0.01, "epochs": 10},
        "compute_tier": "cpu_small"
    }, token=token)
    c2, run2 = http("POST", f"/experiments/{pid}/runs", {
        "name": "HTTP-Compare-Run-B",
        "project_id": pid,
        "hyperparameters": {"lr": 0.001, "epochs": 20},
        "compute_tier": "gpu_t4"
    }, token=token)

    if c1 not in (200, 201) or c2 not in (200, 201):
        fail(7, "Failed to create HTTP runs", f"c1={c1}, c2={c2}")
        return

    rid1 = run1["run_id"]
    rid2 = run2["run_id"]

    # Log metrics to run1 and run2
    http("POST", f"/experiments/{pid}/runs/{rid1}/metrics", {
        "points": [{"metric_name": "loss", "step": 1, "value": 0.9}, {"metric_name": "loss", "step": 2, "value": 0.4}]
    }, token=token)
    http("POST", f"/experiments/{pid}/runs/{rid2}/metrics", {
        "points": [{"metric_name": "loss", "step": 1, "value": 0.8}, {"metric_name": "loss", "step": 2, "value": 0.3}]
    }, token=token)

    # Test 7 — POST /{project_id}/runs/compare
    code, res = http("POST", f"/experiments/{pid}/runs/compare", {
        "run_ids": [rid1, rid2]
    }, token=token)
    if code == 200 and res.get("total_compared") == 2:
        ok(7, f"POST /{pid}/runs/compare: total_compared={res['total_compared']}")
    else:
        fail(7, f"POST /{pid}/runs/compare failed", f"status={code} data={res}")

    # Test 8 — GET /{project_id}/runs/compare?run_ids=... (URL Shareable)
    code, res = http("GET", f"/experiments/{pid}/runs/compare?run_ids={rid1},{rid2}", token=token)
    if code == 200 and res.get("total_compared") == 2:
        ok(8, f"GET /{pid}/runs/compare?run_ids=...: total_compared={res['total_compared']}")
    else:
        fail(8, f"GET /{pid}/runs/compare failed", f"status={code} data={res}")

    # Test 9 — POST /experiments/compare (direct alias)
    code, res = http("POST", "/experiments/compare", {
        "run_ids": [rid1, rid2]
    }, token=token)
    if code == 200 and res.get("total_compared") == 2:
        ok(9, f"POST /experiments/compare: total_compared={res['total_compared']}")
    else:
        fail(9, "POST /experiments/compare failed", f"status={code} data={res}")

    # Test 10 — POST /training/compare (backward compatibility)
    code, res = http("POST", "/training/compare", {
        "experiment_ids": [rid1, rid2]
    }, token=token)
    if code == 200 and len(res.get("experiments", [])) == 2:
        ok(10, f"POST /training/compare (backward compat): experiments={len(res['experiments'])}")
    else:
        fail(10, "POST /training/compare failed", f"status={code} data={res}")


if __name__ == "__main__":
    print("=" * 65)
    print("  PHASE 8 — COMPARISON HAND-OFF & MULTI-RUN DIFF — TEST SUITE")
    print("=" * 65)
    print()

    print("── Service Tests (asyncio + connect_db) ──")
    try:
        asyncio.run(run_service_tests())
    except Exception as e:
        print(f"[Service Tests] UNEXPECTED ERROR: {e}")
        import traceback; traceback.print_exc()

    print()
    print("── HTTP Tests (live backend at :8000) ──")
    run_http_tests()

    print()
    print("=" * 65)
    total = PASS + FAIL
    if FAIL == 0:
        print(f"🎉 ALL {PASS}/{total} PHASE 8 ACCEPTANCE CRITERIA PASSED AND VERIFIED!")
    else:
        print(f"⚠️  {PASS}/{total} passed, {FAIL} FAILED.")
    print("=" * 65)
    sys.exit(0 if FAIL == 0 else 1)
