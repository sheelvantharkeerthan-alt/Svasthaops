"""
SvasthaOps Python SDK — Background Thread-Safe Metric Buffer
"""
import time
import threading
import queue
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Callable


class MetricBuffer:
    """
    Non-blocking background metric queue and batch flusher.
    Ensures zero training lag when logging thousands of high-frequency steps.
    """

    def __init__(
        self,
        flush_callback: Callable[[List[Dict[str, Any]]], None],
        batch_size: int = 25,
        flush_interval_sec: float = 1.0,
    ):
        self.flush_callback = flush_callback
        self.batch_size = batch_size
        self.flush_interval_sec = flush_interval_sec

        self._queue: queue.Queue = queue.Queue()
        self._stop_event = threading.Event()
        self._lock = threading.Lock()
        self._last_flush_time = time.time()

        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()

    def add_point(self, point: Dict[str, Any]):
        """Add a single metric point to the background buffer."""
        if "timestamp" not in point:
            point["timestamp"] = datetime.now(timezone.utc).isoformat()
        self._queue.put(point)
        if self._queue.qsize() >= self.batch_size:
            self.flush(wait=False)

    def add_points(self, points: List[Dict[str, Any]]):
        """Add multiple metric points to the background buffer."""
        now_str = datetime.now(timezone.utc).isoformat()
        for p in points:
            if "timestamp" not in p:
                p["timestamp"] = now_str
            self._queue.put(p)
        if self._queue.qsize() >= self.batch_size:
            self.flush(wait=False)

    def flush(self, wait: bool = True):
        """Drain currently queued points and trigger flush callback."""
        batch = []
        while not self._queue.empty():
            try:
                item = self._queue.get_nowait()
                batch.append(item)
                self._queue.task_done()
            except queue.Empty:
                break

        if batch:
            try:
                self.flush_callback(batch)
            except Exception as e:
                # Fallback print without crashing training script
                print(f"[svastha.buffer] Warning: Failed to flush {len(batch)} metric points: {e}")

        self._last_flush_time = time.time()

    def _worker(self):
        """Background thread periodic flush loop."""
        while not self._stop_event.is_set():
            time.sleep(0.2)
            now = time.time()
            if (now - self._last_flush_time) >= self.flush_interval_sec and not self._queue.empty():
                self.flush(wait=False)

    def shutdown(self):
        """Drain all pending metrics and shut down background thread."""
        self._stop_event.set()
        self.flush(wait=True)
        if self._thread.is_alive():
            self._thread.join(timeout=3.0)
