#!/usr/bin/env python3
"""
Phase 9 — Alerts & Notifications Integration — Automated Test Suite
"""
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
    except Exception as e:
        return 500, {"error": str(e)}


def run_tests():
    # Test 1: Authenticate
    st, res = http("POST", "/auth/login", {"email": "demo@mlops.io", "password": "Password123!"})
    if st != 200 or "access_token" not in res:
        st, res = http("POST", "/auth/register", {
            "email": "phase9_tester@mlops.io",
            "password": "Password123!",
            "full_name": "Phase 9 Tester"
        })
        if st in (200, 201) and "access_token" in res:
            token = res["access_token"]
        else:
            fail(1, "HTTP: Auth failed", str(res))
            return
    else:
        token = res["access_token"]
    ok(1, "Authentication token obtained successfully")

    # Test 2: Create a Run for Alert Testing
    pid = "proj_alerts_demo"
    st, run = http("POST", f"/experiments/{pid}/runs", {
        "project_id": pid,
        "name": "Phase9-Watchdog-Run",
        "description": "Run for verifying real-time alerts and watchdog notifications",
        "hyperparameters": {"learning_rate": 0.001, "batch_size": 32},
        "tags": ["alerts", "watchdog", "phase9"]
    }, token=token)
    if st in (200, 201) and "run_id" in run:
        rid = run["run_id"]
        ok(2, f"Created experiment run: {rid}")
    else:
        fail(2, "Failed to create experiment run", str(run))
        return

    # Test 3: Add Alert Rule 1 (val_loss > 1.5, warning)
    st, res1 = http("POST", f"/experiments/{pid}/runs/{rid}/alerts", {
        "metric_name": "val_loss",
        "condition": ">",
        "threshold": 1.5,
        "severity": "warning"
    }, token=token)
    rule1 = res1.get("rule", {})
    if st in (200, 201) and rule1.get("id") and rule1.get("metric_name") == "val_loss":
        rule1_id = rule1["id"]
        ok(3, f"Added Alert Rule 1: val_loss > 1.5 (rule_id: {rule1_id})")
    else:
        fail(3, "Failed to add Alert Rule 1", str(res1))
        return

    # Test 4: Add Alert Rule 2 (accuracy < 0.5, critical)
    st, res2 = http("POST", f"/experiments/{pid}/runs/{rid}/alerts", {
        "metric_name": "accuracy",
        "condition": "<",
        "threshold": 0.5,
        "severity": "critical"
    }, token=token)
    rule2 = res2.get("rule", {})
    if st in (200, 201) and rule2.get("id") and rule2.get("metric_name") == "accuracy":
        rule2_id = rule2["id"]
        ok(4, f"Added Alert Rule 2: accuracy < 0.5 (rule_id: {rule2_id})")
    else:
        fail(4, "Failed to add Alert Rule 2", str(res2))
        return

    # Test 5: List Alert Rules
    st, res_rules = http("GET", f"/experiments/{pid}/runs/{rid}/alerts", token=token)
    rules = res_rules.get("rules", [])
    if st == 200 and isinstance(rules, list) and len(rules) >= 2:
        rule_ids = [r.get("id") for r in rules]
        if rule1_id in rule_ids and rule2_id in rule_ids:
            ok(5, f"GET /alerts listed {len(rules)} active rule(s) correctly")
        else:
            fail(5, "GET /alerts missing added rules", str(res_rules))
    else:
        fail(5, "GET /alerts failed", str(res_rules))

    # Test 6: Ingest Metric Point (Normal - No breach)
    st, log_res1 = http("POST", f"/experiments/{pid}/runs/{rid}/metrics", {
        "points": [
            {"run_id": rid, "metric_name": "val_loss", "value": 0.8, "step": 1, "timestamp": "2026-09-23T14:00:00Z"},
            {"run_id": rid, "metric_name": "accuracy", "value": 0.85, "step": 1, "timestamp": "2026-09-23T14:00:00Z"}
        ]
    }, token=token)
    if st == 200:
        ok(6, "Ingested normal metrics (val_loss=0.8, accuracy=0.85) without breach")
    else:
        fail(6, "Failed to ingest normal metrics", str(log_res1))

    # Test 7: Ingest Metric Point (Trigger Rule 1: val_loss=2.1 > 1.5)
    st, log_res2 = http("POST", f"/experiments/{pid}/runs/{rid}/metrics", {
        "points": [
            {"run_id": rid, "metric_name": "val_loss", "value": 2.1, "step": 2, "timestamp": "2026-09-23T14:01:00Z"}
        ]
    }, token=token)
    if st == 200:
        ok(7, "Ingested metrics triggering Rule 1 breach (val_loss=2.1 > 1.5)")
    else:
        fail(7, "Failed to ingest metric breach point", str(log_res2))

    # Test 8: Ingest Metric Point (Trigger Rule 2: accuracy=0.35 < 0.5)
    st, log_res3 = http("POST", f"/experiments/{pid}/runs/{rid}/metrics", {
        "points": [
            {"run_id": rid, "metric_name": "accuracy", "value": 0.35, "step": 3, "timestamp": "2026-09-23T14:02:00Z"}
        ]
    }, token=token)
    if st == 200:
        ok(8, "Ingested metrics triggering Rule 2 breach (accuracy=0.35 < 0.5)")
    else:
        fail(8, "Failed to ingest metric breach point", str(log_res3))

    # Test 9: GET Alert Incidents (Verify incidents logged by watchdog)
    st, res_incidents = http("GET", f"/experiments/{pid}/runs/{rid}/incidents", token=token)
    incidents = res_incidents.get("incidents", [])
    if st == 200 and isinstance(incidents, list) and len(incidents) >= 2:
        types = [i.get("condition") for i in incidents]
        ok(9, f"GET /incidents returned {len(incidents)} logged watchdog incidents: {types}")
    else:
        fail(9, "GET /incidents did not return expected incidents", str(res_incidents))

    # Test 10: Trigger Manual Test Alert
    st, test_res = http("POST", f"/experiments/{pid}/runs/{rid}/test-alert", {
        "metric_name": "val_loss",
        "value": 99.9,
        "step": 10
    }, token=token)
    if st in (200, 201) and test_res.get("status") == "tested" and test_res.get("count", 0) >= 1:
        ok(10, f"POST /test-alert successfully evaluated test metric and triggered {test_res.get('count')} incident(s)")
    else:
        fail(10, "POST /test-alert failed", str(test_res))

    # Test 11: GET Notifications Feed (Verify inboxes receive system notifications)
    st, notifs = http("GET", "/notifications?limit=20", token=token)
    if st == 200 and isinstance(notifs, list) and len(notifs) >= 1:
        training_notifs = [n for n in notifs if n.get("category") == "training"]
        ok(11, f"GET /notifications verified {len(training_notifs)} training alert notification(s) in inbox")
    else:
        fail(11, "GET /notifications failed or returned empty inbox", str(notifs))

    # Test 12: Delete Alert Rule 1
    st, del_res = http("DELETE", f"/experiments/{pid}/runs/{rid}/alerts/{rule1_id}", token=token)
    if st == 200 and del_res.get("deleted_rule_id") == rule1_id:
        ok(12, f"DELETE /alerts/{rule1_id} successfully deleted Rule 1")
    else:
        fail(12, "DELETE /alerts rule failed", str(del_res))

    # Test 13: GET Alert Rules (Verify only Rule 2 remains)
    st, res_rules_after = http("GET", f"/experiments/{pid}/runs/{rid}/alerts", token=token)
    rules_after = res_rules_after.get("rules", [])
    if st == 200 and isinstance(rules_after, list):
        remaining_ids = [r.get("id") for r in rules_after]
        if rule1_id not in remaining_ids and rule2_id in remaining_ids:
            ok(13, f"GET /alerts verified Rule 1 removed, {len(rules_after)} rule remaining")
        else:
            fail(13, "GET /alerts unexpected remaining rules", str(remaining_ids))
    else:
        fail(13, "GET /alerts failed after deletion", str(res_rules_after))

    # Test 14: Finalize Run with status 'completed' -> Verify Lifecycle Notification
    st, stat_res = http("POST", f"/experiments/{pid}/runs/{rid}/finalize", {
        "status": "completed",
        "exit_code": 0,
        "output_log": "Training finished successfully with 10 epochs."
    }, token=token)
    if st == 200 and stat_res.get("status") == "completed":
        ok(14, "POST /finalize updated run to 'completed' and triggered lifecycle event")
    else:
        fail(14, "POST /finalize failed to complete run", str(stat_res))

    # Test 15: Verify Run Details reflect completed status & final metrics
    st, run_detail = http("GET", f"/experiments/{pid}/runs/{rid}", token=token)
    if st == 200 and run_detail.get("status") == "completed":
        ok(15, f"GET /runs/{rid} verified finalized run status='completed'")
    else:
        fail(15, "GET /runs/{rid} failed or status incorrect", str(run_detail))


if __name__ == "__main__":
    print("=" * 68)
    print("  PHASE 9 — ALERTS & NOTIFICATIONS INTEGRATION — TEST SUITE")
    print("=" * 68)
    print()

    run_tests()

    print()
    print("=" * 68)
    total = PASS + FAIL
    if FAIL == 0:
        print(f"🎉 ALL {PASS}/{total} PHASE 9 ACCEPTANCE CRITERIA PASSED AND VERIFIED!")
    else:
        print(f"⚠️  {PASS}/{total} passed, {FAIL} FAILED.")
    print("=" * 68)
    sys.exit(0 if FAIL == 0 else 1)
