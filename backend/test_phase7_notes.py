#!/usr/bin/env python3
"""
Phase 7 — Notes, Hypotheses & Line Comments — Automated Test Suite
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
    pid = "proj_phase7_unit_test"

    # Create a test run
    run = await Svc.create_run_record(pid, "Phase 7 Unit Test Run", source="sdk")
    rid = run["run_id"]

    # Test 1 — add typed notes
    n1 = await Svc.add_run_note(pid, rid, "Observation: loss drops sharply after step 50", note_type="note", author="alice")
    n2 = await Svc.add_run_note(pid, rid, "Hypothesis: warmup prevents gradient explosion", note_type="hypothesis", author="bob")
    assert n1["total_notes"] == 1
    assert n2["total_notes"] == 2
    ok(1, f"Service add_run_note: total={n2['total_notes']}")

    # Test 2 — list notes (newest first)
    n_list = await Svc.list_run_notes(pid, rid)
    assert len(n_list["notes"]) == 2
    assert n_list["notes"][0]["type"] == "hypothesis"  # newest first
    ok(2, f"Service list_run_notes: {len(n_list['notes'])} notes returned (reversed order verified)")

    # Test 3 — delete note by index
    del_res = await Svc.delete_run_note(pid, rid, 0)
    assert del_res["remaining"] == 1
    ok(3, f"Service delete_run_note: remaining={del_res['remaining']}")

    # Test 4 — set and get hypothesis
    hyp_payload = {
        "reasoning": "Cosine annealing scheduler should achieve lower validation loss",
        "expected_metrics": {"val_loss": 0.22, "val_acc": 0.94},
        "expected_outcome": "Model achieves SOTA on validation set within 20 epochs",
    }
    set_h = await Svc.set_run_hypothesis(pid, rid, hyp_payload)
    assert set_h["hypothesis"]["expected_metrics"]["val_loss"] == 0.22
    get_h = await Svc.get_run_hypothesis(pid, rid)
    assert get_h["hypothesis"]["expected_outcome"] == hyp_payload["expected_outcome"]
    ok(4, f"Service set & get hypothesis: {get_h['hypothesis']['expected_metrics']}")

    # Test 5 — add and list chart annotations
    a1 = await Svc.add_chart_annotation(pid, rid, "loss", 100, "Learning rate decreased 10x", author="alice")
    a2 = await Svc.add_chart_annotation(pid, rid, "accuracy", 150, "Accuracy plateau reached", author="bob")
    assert a1["total"] == 1
    assert a2["total"] == 2
    ann_all = await Svc.list_chart_annotations(pid, rid)
    assert len(ann_all["annotations"]) == 2
    ann_loss = await Svc.list_chart_annotations(pid, rid, metric_name="loss")
    assert len(ann_loss["annotations"]) == 1
    ok(5, f"Service chart annotations: total={len(ann_all['annotations'])}, loss_only={len(ann_loss['annotations'])}")

    # Test 6 — delete chart annotation
    del_ann = await Svc.delete_chart_annotation(pid, rid, 0)
    assert del_ann["remaining"] == 1
    ok(6, f"Service delete_chart_annotation: remaining={del_ann['remaining']}")

    # Test 7 — add and list log comments
    c1 = await Svc.add_log_comment(pid, rid, 42, "Check why CUDA memory spikes on this line", line_excerpt="tensor allocation [1024, 1024]", author="carol")
    c2 = await Svc.add_log_comment(pid, rid, 10, "Epoch 1 start timestamp", line_excerpt="Epoch 1/5 started", author="dave")
    assert c1["total"] == 1
    assert c2["total"] == 2
    comments = await Svc.list_log_comments(pid, rid)
    assert len(comments["comments"]) == 2
    assert comments["comments"][0]["line_number"] == 10  # sorted by line number
    assert comments["comments"][1]["line_number"] == 42
    ok(7, f"Service log comments: {len(comments['comments'])} comments (sorted by line_number)")


def run_http_tests():
    # Test 8 — login
    code, data = http("POST", "/auth/login", {"email": "demo@mlops.io", "password": "Password123!"})
    if code != 200 or "access_token" not in data:
        fail(8, "Login failed", f"status={code}")
        return
    token = data["access_token"]
    ok(8, "Login succeeded")

    # Get or create project
    code, proj_list = http("GET", "/projects", token=token)
    pid = "all"
    if code == 200 and isinstance(proj_list, list) and proj_list:
        pid = proj_list[0]["id"]

    # Create run
    code, run = http("POST", f"/experiments/{pid}/runs", {
        "name": "Phase7-Notes-Test",
        "project_id": pid,
        "entry_point": "train.py",
        "source": "sdk",
    }, token=token)
    if code not in (200, 201):
        fail(9, f"Could not create run, status={code}", str(run))
        return
    rid = run["run_id"]

    # Test 9 — POST /notes (note)
    code, res = http("POST", f"/experiments/{pid}/runs/{rid}/notes", {
        "text": "Baseline test note",
        "type": "note"
    }, token=token)
    if code == 200 and res.get("note", {}).get("text") == "Baseline test note":
        ok(9, f"POST /notes (note): total={res.get('total_notes')}")
    else:
        fail(9, "POST /notes failed", f"status={code} data={res}")

    # Test 10 — POST /notes (hypothesis)
    code, res = http("POST", f"/experiments/{pid}/runs/{rid}/notes", {
        "text": "Hypothesis: Batch size 32 converges faster than 64",
        "type": "hypothesis"
    }, token=token)
    if code == 200 and res.get("note", {}).get("type") == "hypothesis":
        ok(10, f"POST /notes (hypothesis): type={res.get('note', {}).get('type')}")
    else:
        fail(10, "POST /notes (hypothesis) failed", f"status={code} data={res}")

    # Test 11 — GET /notes
    code, res = http("GET", f"/experiments/{pid}/runs/{rid}/notes", token=token)
    if code == 200 and len(res.get("notes", [])) == 2:
        ok(11, f"GET /notes: returned {len(res.get('notes'))} notes")
    else:
        fail(11, "GET /notes failed", f"status={code} data={res}")

    # Test 12 — DELETE /notes/0
    code, res = http("DELETE", f"/experiments/{pid}/runs/{rid}/notes/0", token=token)
    if code == 200 and res.get("remaining") == 1:
        ok(12, f"DELETE /notes/0: remaining={res.get('remaining')}")
    else:
        fail(12, "DELETE /notes/0 failed", f"status={code} data={res}")

    # Test 13 — PUT /hypothesis
    hyp_body = {
        "reasoning": "Gradient accumulation reduces memory overhead while simulating large batch size",
        "expected_metrics": {"val_loss": 0.18, "val_accuracy": 0.95},
        "expected_outcome": "Peak accuracy reached at step 500",
    }
    code, res = http("PUT", f"/experiments/{pid}/runs/{rid}/hypothesis", hyp_body, token=token)
    if code == 200 and res.get("hypothesis", {}).get("expected_metrics", {}).get("val_loss") == 0.18:
        ok(13, f"PUT /hypothesis: saved metrics={res.get('hypothesis', {}).get('expected_metrics')}")
    else:
        fail(13, "PUT /hypothesis failed", f"status={code} data={res}")

    # Test 14 — GET /hypothesis
    code, res = http("GET", f"/experiments/{pid}/runs/{rid}/hypothesis", token=token)
    if code == 200 and res.get("hypothesis", {}).get("expected_outcome") == hyp_body["expected_outcome"]:
        ok(14, f"GET /hypothesis: outcome={res.get('hypothesis', {}).get('expected_outcome')}")
    else:
        fail(14, "GET /hypothesis failed", f"status={code} data={res}")

    # Test 15 — POST & GET /annotations
    code, res = http("POST", f"/experiments/{pid}/runs/{rid}/annotations", {
        "metric_name": "val_loss",
        "step": 200,
        "text": "Plateau learning rate decay triggered"
    }, token=token)
    if code == 200 and res.get("annotation", {}).get("step") == 200:
        code_get, res_get = http("GET", f"/experiments/{pid}/runs/{rid}/annotations", token=token)
        if code_get == 200 and len(res_get.get("annotations", [])) >= 1:
            ok(15, f"POST & GET /annotations: {len(res_get['annotations'])} annotation(s) active")
        else:
            fail(15, "GET /annotations failed", f"status={code_get} data={res_get}")
    else:
        fail(15, "POST /annotations failed", f"status={code} data={res}")

    # Test 16 — DELETE /annotations/0
    code, res = http("DELETE", f"/experiments/{pid}/runs/{rid}/annotations/0", token=token)
    if code == 200 and "remaining" in res:
        ok(16, f"DELETE /annotations/0: remaining={res.get('remaining')}")
    else:
        fail(16, "DELETE /annotations/0 failed", f"status={code} data={res}")

    # Test 17 — POST & GET /log-comments
    code, res = http("POST", f"/experiments/{pid}/runs/{rid}/log-comments", {
        "line_number": 15,
        "text": "Model parameters initialized with Xavier normal",
        "line_excerpt": "Weight init: xavier_normal"
    }, token=token)
    if code == 200 and res.get("comment", {}).get("line_number") == 15:
        code_get, res_get = http("GET", f"/experiments/{pid}/runs/{rid}/log-comments", token=token)
        if code_get == 200 and len(res_get.get("comments", [])) >= 1:
            ok(17, f"POST & GET /log-comments: {len(res_get['comments'])} comment(s) on log lines")
        else:
            fail(17, "GET /log-comments failed", f"status={code_get} data={res_get}")
    else:
        fail(17, "POST /log-comments failed", f"status={code} data={res}")


if __name__ == "__main__":
    print("=" * 65)
    print("  PHASE 7 — NOTES, HYPOTHESES & LINE COMMENTS — TEST SUITE")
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
        print(f"🎉 ALL {PASS}/{total} PHASE 7 ACCEPTANCE CRITERIA PASSED AND VERIFIED!")
    else:
        print(f"⚠️  {PASS}/{total} passed, {FAIL} FAILED.")
    print("=" * 65)
    sys.exit(0 if FAIL == 0 else 1)
