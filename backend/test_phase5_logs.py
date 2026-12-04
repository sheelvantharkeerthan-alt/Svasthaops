import asyncio
import os
import json
import urllib.request
import urllib.error
from app.core.database import connect_db, get_database
from app.core.security import create_access_token
from app.services.experiment_service import ExperimentIngestionService


async def run_tests():
    await connect_db()
    db = get_database()

    # Get demo user token
    demo_user = await db.users.find_one({"email": "demo@mlops.io"})
    if not demo_user:
        user_res = await db.users.insert_one({
            "email": "demo@mlops.io",
            "password_hash": "test",
            "full_name": "Demo User",
            "role": "engineer"
        })
        user_id = str(user_res.inserted_id)
    else:
        user_id = str(demo_user["_id"])

    token = create_access_token({"sub": user_id, "email": "demo@mlops.io"})
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }

    # 1. Direct Service Unit Tests
    run_res = await ExperimentIngestionService.create_run_record(
        project_id="test_proj_p5",
        name="ResNet-50 Phase 5 Log Test",
        entry_point="train_resnet.py",
        hyperparameters={"learning_rate": 0.001, "batch_size": 32},
        compute_tier="gpu_t4",
        user_id=user_id
    )
    run_id = run_res["run_id"]
    assert run_id is not None
    print(f"\n[Test 1] ✅ Created run record: {run_id}")

    # 2. Append real-time logs (including ANSI color codes and different severity levels)
    ansi_log_1 = (
        "\x1b[32m[2026-09-23 13:00:01] [INFO] Model initialized on device cuda:0\x1b[0m\n"
        "[2026-09-23 13:00:02] [INFO] Epoch 1/5 - Dataset size: 50,000 samples\n"
        "[2026-09-23 13:00:03] [METRIC] Step 100: loss: 0.8421, accuracy: 68.4%\n"
        "[2026-09-23 13:00:04] [WARN] Deprecated parameter 'lr_decay' encountered in optimizer config\n"
        "[2026-09-23 13:00:05] [METRIC] Step 200: loss: 0.5120, accuracy: 81.2%"
    )

    append_res = await ExperimentIngestionService.append_run_logs(
        project_id="test_proj_p5",
        run_id=run_id,
        log_text=ansi_log_1,
        level="info"
    )
    assert append_res["appended"] is True
    print("[Test 2] ✅ Appended initial batch of stdout log lines")

    # 3. Append error log chunk
    error_log = (
        "[2026-09-23 13:00:06] [ERROR] CUDA out of memory in tensor allocation [1024, 1024, 512]\n"
        "Traceback (most recent call last):\n"
        "  File 'train_resnet.py', line 45, in forward\n"
        "RuntimeError: CUDA error: out of memory"
    )
    await ExperimentIngestionService.append_run_logs(
        project_id="test_proj_p5",
        run_id=run_id,
        log_text=error_log,
        level="error"
    )
    print("[Test 3] ✅ Appended error traceback log chunk")

    # 4. Query structured logs via Service
    all_logs = await ExperimentIngestionService.get_run_logs(
        project_id="test_proj_p5",
        run_id=run_id
    )
    assert all_logs["run_id"] == run_id
    assert all_logs["total_lines"] >= 8
    assert len(all_logs["lines"]) >= 8
    # Verify ANSI codes stripped
    assert "\x1b[32m" not in all_logs["raw"]
    print(f"[Test 4] ✅ Retrieved all {all_logs['total_lines']} structured log lines")

    # 5. Test log level filters
    error_logs = await ExperimentIngestionService.get_run_logs(
        project_id="test_proj_p5",
        run_id=run_id,
        level="error"
    )
    assert len(error_logs["lines"]) >= 2
    for l in error_logs["lines"]:
        assert l["level"] == "error"
    print(f"[Test 5] ✅ Verified error filter returned {len(error_logs['lines'])} error lines")

    metric_logs = await ExperimentIngestionService.get_run_logs(
        project_id="test_proj_p5",
        run_id=run_id,
        level="metric"
    )
    assert len(metric_logs["lines"]) >= 2
    for l in metric_logs["lines"]:
        assert l["level"] == "metric"
    print(f"[Test 6] ✅ Verified metric filter returned {len(metric_logs['lines'])} metric lines")

    # 6. Test search filter
    search_res = await ExperimentIngestionService.get_run_logs(
        project_id="test_proj_p5",
        run_id=run_id,
        search="loss"
    )
    assert len(search_res["lines"]) >= 2
    for l in search_res["lines"]:
        assert "loss" in l["content"].lower()
    print(f"[Test 7] ✅ Search for 'loss' matched {len(search_res['lines'])} lines")

    # 7. Live Server HTTP API Tests (Login to get live token first)
    login_req = urllib.request.Request(
        "http://127.0.0.1:8000/api/v1/auth/login",
        data=json.dumps({"email": "demo@mlops.io", "password": "Password123!"}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    with urllib.request.urlopen(login_req) as login_resp:
        login_data = json.loads(login_resp.read().decode("utf-8"))
        live_token = login_data["access_token"]
        live_headers = {
            "Authorization": f"Bearer {live_token}",
            "Content-Type": "application/json"
        }

    base_url = "http://127.0.0.1:8000/api/v1/experiments"

    def http_req(url, method="GET", data=None):
        req = urllib.request.Request(url, headers=live_headers, method=method)
        if data is not None:
            req.data = json.dumps(data).encode("utf-8")
        with urllib.request.urlopen(req) as resp:
            return resp.status, resp.headers, resp.read().decode("utf-8")

    # Create run via HTTP
    proj_id = "test_live_p5"
    st, _, create_body = http_req(
        f"{base_url}/{proj_id}/runs",
        method="POST",
        data={
            "name": "Live HTTP Run P5",
            "project_id": proj_id,
            "entry_point": "train_http.py",
            "hyperparameters": {"lr": 0.01}
        }
    )
    assert st == 200
    http_run_id = json.loads(create_body)["run_id"]
    print(f"[Test 8] ✅ Created live run via HTTP: {http_run_id}")

    # 7a. POST /{project_id}/runs/{run_id}/logs
    status, _, body = http_req(
        f"{base_url}/{proj_id}/runs/{http_run_id}/logs",
        method="POST",
        data={
            "log_text": "[2026-09-23 13:00:01] [INFO] Model initialized on cuda:0\n[2026-09-23 13:00:02] [METRIC] Step 10: loss: 0.421",
            "level": "info"
        }
    )
    assert status == 200
    post_data = json.loads(body)
    assert post_data["appended"] is True
    print("[Test 9] ✅ POST /{project_id}/runs/{run_id}/logs HTTP API successfully appended live log")

    # 7b. GET /{project_id}/runs/{run_id}/logs
    status, _, body = http_req(f"{base_url}/{proj_id}/runs/{http_run_id}/logs")
    assert status == 200
    data = json.loads(body)
    assert data["run_id"] == http_run_id
    assert len(data["lines"]) >= 2
    print("[Test 10] ✅ GET /{project_id}/runs/{run_id}/logs HTTP API returned 200 OK")

    # 7c. GET /{project_id}/runs/{run_id}/logs/download
    status, resp_hdrs, raw_text = http_req(f"{base_url}/{proj_id}/runs/{http_run_id}/logs/download")
    assert status == 200
    assert "Step 10: loss" in raw_text
    print("[Test 11] ✅ GET /{project_id}/runs/{run_id}/logs/download HTTP API returned log stream")

    # 7d. GET /{experiment_id}/logs alias
    status, _, body = http_req(f"{base_url}/{http_run_id}/logs")
    assert status == 200
    assert json.loads(body)["run_id"] == http_run_id
    print("[Test 12] ✅ Direct lookup GET /{experiment_id}/logs HTTP API returned 200 OK")

    print("\n🎉 ALL PHASE 5 ACCEPTANCE CRITERIA PASSED AND VERIFIED!")


if __name__ == "__main__":
    asyncio.run(run_tests())

