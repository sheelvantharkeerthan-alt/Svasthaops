"""
Base trainer interface — all framework adapters implement this contract.
"""
from abc import ABC, abstractmethod
from typing import Any, Dict, Optional, Callable
import time


class TrainingCallback:
    """Callback for reporting training progress to the database."""

    def __init__(self, on_metric: Callable, on_log: Callable, on_progress: Callable):
        self.on_metric = on_metric    # (key, value, step) -> None
        self.on_log = on_log          # (message, level) -> None
        self.on_progress = on_progress  # (progress_pct, current_epoch, total_epochs) -> None

    def log_metric(self, key: str, value: float, step: Optional[int] = None):
        self.on_metric(key, value, step)

    def log(self, message: str, level: str = "info"):
        self.on_log(message, level)

    def set_progress(self, progress: float, current_epoch: int = 0, total_epochs: int = 0):
        self.on_progress(progress, current_epoch, total_epochs)


class BaseTrainer(ABC):
    """Abstract base class for all ML framework trainers."""

    def __init__(self, algorithm: str, hyperparameters: Dict[str, Any]):
        self.algorithm = algorithm
        self.hyperparameters = hyperparameters
        self.model = None
        self.metrics: Dict[str, Any] = {}

    @abstractmethod
    def train(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Train the model and return final metrics."""
        pass

    @abstractmethod
    def save_model(self, path: str) -> str:
        """Save the trained model to the given path. Returns the actual save path."""
        pass

    @abstractmethod
    def get_supported_algorithms(self) -> list:
        """Return list of supported algorithm names."""
        pass


def load_dataset(dataset_config: Dict[str, Any]):
    """Load a dataset by name or from a custom file."""
    from sklearn.model_selection import train_test_split
    import numpy as np

    name = dataset_config.get("name", "iris")
    test_size = dataset_config.get("test_size", 0.2)
    random_state = dataset_config.get("random_state", 42)

    if name == "iris":
        from sklearn.datasets import load_iris
        data = load_iris()
    elif name == "digits":
        from sklearn.datasets import load_digits
        data = load_digits()
    elif name == "wine":
        from sklearn.datasets import load_wine
        data = load_wine()
    elif name == "breast_cancer":
        from sklearn.datasets import load_breast_cancer
        data = load_breast_cancer()
    elif name == "diabetes":
        from sklearn.datasets import load_diabetes
        data = load_diabetes()
    elif name == "california_housing":
        from sklearn.datasets import fetch_california_housing
        data = fetch_california_housing()
    else:
        # Default to iris for unknown datasets
        from sklearn.datasets import load_iris
        data = load_iris()

    X_train, X_test, y_train, y_test = train_test_split(
        data.data, data.target, test_size=test_size, random_state=random_state
    )

    feature_names = list(data.feature_names) if hasattr(data, 'feature_names') else [f"f{i}" for i in range(data.data.shape[1])]
    is_classification = name not in ("diabetes", "california_housing")

    return X_train, X_test, y_train, y_test, feature_names, is_classification
