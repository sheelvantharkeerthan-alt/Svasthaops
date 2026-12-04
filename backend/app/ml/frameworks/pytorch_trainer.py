"""
PyTorch framework adapter — neural network training with epoch-level progress.
"""
import time
import numpy as np
from typing import Any, Dict
from app.ml.frameworks.base import BaseTrainer, TrainingCallback


class PyTorchTrainer(BaseTrainer):
    """Trainer for PyTorch neural network models."""

    ALGORITHMS = {
        "neural_net": "Feed-Forward Neural Network",
        "deep_net": "Deep Neural Network (3+ layers)",
        "logistic": "Logistic Regression (PyTorch)",
    }

    def get_supported_algorithms(self) -> list:
        return list(self.ALGORITHMS.keys())

    def train(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Train a PyTorch model with epoch-level progress."""
        try:
            import torch
            import torch.nn as nn
            import torch.optim as optim
            from torch.utils.data import DataLoader, TensorDataset
        except ImportError:
            callback.log("⚠️ PyTorch not installed. Running in simulation mode.", "warning")
            return self._simulated_training(X_train, y_train, X_test, y_test, callback)

        # Configuration
        epochs = int(self.hyperparameters.get("epochs", 50))
        lr = float(self.hyperparameters.get("learning_rate", 0.001))
        batch_size = int(self.hyperparameters.get("batch_size", 32))
        hidden_size = int(self.hyperparameters.get("hidden_size", 64))

        n_features = X_train.shape[1]
        n_classes = len(np.unique(y_train))
        is_classification = n_classes <= 20

        callback.log(f"🔧 Initializing PyTorch {self.ALGORITHMS.get(self.algorithm, 'Neural Net')}...")
        callback.log(f"📊 Config: epochs={epochs}, lr={lr}, batch_size={batch_size}, hidden={hidden_size}")
        callback.set_progress(5, 0, epochs)

        # Build model
        if self.algorithm == "deep_net":
            model = nn.Sequential(
                nn.Linear(n_features, hidden_size),
                nn.ReLU(), nn.BatchNorm1d(hidden_size), nn.Dropout(0.3),
                nn.Linear(hidden_size, hidden_size // 2),
                nn.ReLU(), nn.BatchNorm1d(hidden_size // 2), nn.Dropout(0.2),
                nn.Linear(hidden_size // 2, hidden_size // 4),
                nn.ReLU(),
                nn.Linear(hidden_size // 4, n_classes if is_classification else 1),
            )
        elif self.algorithm == "logistic":
            model = nn.Sequential(nn.Linear(n_features, n_classes if is_classification else 1))
        else:  # neural_net
            model = nn.Sequential(
                nn.Linear(n_features, hidden_size),
                nn.ReLU(), nn.Dropout(0.2),
                nn.Linear(hidden_size, hidden_size // 2),
                nn.ReLU(),
                nn.Linear(hidden_size // 2, n_classes if is_classification else 1),
            )

        # Prepare data
        from sklearn.preprocessing import StandardScaler
        scaler = StandardScaler()
        X_train_s = scaler.fit_transform(X_train)
        X_test_s = scaler.transform(X_test)

        X_train_t = torch.FloatTensor(X_train_s)
        X_test_t = torch.FloatTensor(X_test_s)

        if is_classification:
            y_train_t = torch.LongTensor(y_train.astype(int))
            y_test_t = torch.LongTensor(y_test.astype(int))
            criterion = nn.CrossEntropyLoss()
        else:
            y_train_t = torch.FloatTensor(y_train).unsqueeze(1)
            y_test_t = torch.FloatTensor(y_test).unsqueeze(1)
            criterion = nn.MSELoss()

        dataset = TensorDataset(X_train_t, y_train_t)
        dataloader = DataLoader(dataset, batch_size=batch_size, shuffle=True)

        optimizer = optim.Adam(model.parameters(), lr=lr)
        scheduler = optim.lr_scheduler.StepLR(optimizer, step_size=max(1, epochs // 3), gamma=0.5)

        callback.log(f"📦 Data: {len(X_train)} train / {len(X_test)} test, {n_features} features")
        callback.log("🚀 Training started...")
        callback.set_progress(10, 0, epochs)

        start_time = time.time()
        best_test_loss = float('inf')

        for epoch in range(epochs):
            model.train()
            epoch_loss = 0.0
            n_batches = 0

            for batch_X, batch_y in dataloader:
                optimizer.zero_grad()
                output = model(batch_X)
                loss = criterion(output, batch_y)
                loss.backward()
                optimizer.step()
                epoch_loss += loss.item()
                n_batches += 1

            avg_train_loss = epoch_loss / max(n_batches, 1)
            scheduler.step()

            # Evaluate
            model.eval()
            with torch.no_grad():
                test_output = model(X_test_t)
                test_loss = criterion(test_output, y_test_t).item()

                if is_classification:
                    preds = torch.argmax(test_output, dim=1).numpy()
                    accuracy = (preds == y_test.astype(int)).mean()
                    callback.log_metric("accuracy", round(float(accuracy), 6), step=epoch + 1)

            callback.log_metric("train_loss", round(avg_train_loss, 6), step=epoch + 1)
            callback.log_metric("test_loss", round(test_loss, 6), step=epoch + 1)
            callback.log_metric("learning_rate", round(optimizer.param_groups[0]['lr'], 8), step=epoch + 1)

            if test_loss < best_test_loss:
                best_test_loss = test_loss

            progress = 10 + (epoch + 1) / epochs * 80
            callback.set_progress(progress, epoch + 1, epochs)

            if (epoch + 1) % max(1, epochs // 10) == 0 or epoch == 0 or epoch == epochs - 1:
                extra = f" acc={accuracy:.4f}" if is_classification else ""
                callback.log(f"  Epoch {epoch+1}/{epochs}: train_loss={avg_train_loss:.4f} test_loss={test_loss:.4f}{extra}")

            time.sleep(0.05)  # Small delay for streaming

        train_time = time.time() - start_time
        callback.log(f"✅ Training completed in {train_time:.2f}s")

        # Final metrics
        model.eval()
        with torch.no_grad():
            test_output = model(X_test_t)
            train_output = model(X_train_t)

        metrics = {
            "training_time_seconds": round(train_time, 2),
            "final_train_loss": round(float(criterion(train_output, y_train_t).item()), 6),
            "final_test_loss": round(float(criterion(test_output, y_test_t).item()), 6),
            "best_test_loss": round(best_test_loss, 6),
            "total_epochs": epochs,
            "n_train_samples": len(X_train),
            "n_test_samples": len(X_test),
        }

        if is_classification:
            preds = torch.argmax(test_output, dim=1).numpy()
            from sklearn.metrics import accuracy_score, f1_score
            metrics["accuracy"] = round(accuracy_score(y_test.astype(int), preds), 6)
            metrics["f1_score"] = round(f1_score(y_test.astype(int), preds, average="weighted", zero_division=0), 6)
            callback.log_metric("accuracy", metrics["accuracy"])
            callback.log_metric("f1_score", metrics["f1_score"])

        callback.set_progress(100, epochs, epochs)
        self.model = model
        self.metrics = metrics
        return metrics

    def _simulated_training(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Simulated PyTorch training when torch is not installed."""
        epochs = int(self.hyperparameters.get("epochs", 30))
        callback.log("🔧 Simulated PyTorch training (install torch for real training)")
        callback.log(f"📦 Data: {X_train.shape[0]} train / {X_test.shape[0]} test")
        callback.set_progress(10, 0, epochs)

        start = time.time()
        for epoch in range(epochs):
            # Simulate decreasing loss and increasing accuracy
            train_loss = 2.0 * np.exp(-0.08 * epoch) + np.random.normal(0, 0.02)
            test_loss = 2.2 * np.exp(-0.07 * epoch) + np.random.normal(0, 0.03)
            accuracy = min(0.98, 0.5 + 0.48 * (1 - np.exp(-0.1 * epoch)) + np.random.normal(0, 0.01))

            callback.log_metric("train_loss", round(max(0.01, train_loss), 6), step=epoch + 1)
            callback.log_metric("test_loss", round(max(0.01, test_loss), 6), step=epoch + 1)
            callback.log_metric("accuracy", round(max(0.1, accuracy), 6), step=epoch + 1)

            callback.set_progress(10 + (epoch + 1) / epochs * 85, epoch + 1, epochs)
            if (epoch + 1) % max(1, epochs // 8) == 0:
                callback.log(f"  Epoch {epoch+1}/{epochs}: loss={train_loss:.4f} acc={accuracy:.4f}")
            time.sleep(0.15)

        train_time = time.time() - start
        metrics = {
            "accuracy": round(max(0.1, accuracy), 6),
            "final_train_loss": round(max(0.01, train_loss), 6),
            "final_test_loss": round(max(0.01, test_loss), 6),
            "training_time_seconds": round(train_time, 2),
            "total_epochs": epochs,
            "simulated": True,
        }
        callback.set_progress(100, epochs, epochs)
        self.metrics = metrics
        return metrics

    def save_model(self, path: str) -> str:
        """Save PyTorch model state dict."""
        try:
            import torch
            if self.model:
                save_path = f"{path}.pt"
                torch.save(self.model.state_dict(), save_path)
                return save_path
        except ImportError:
            pass
        return f"{path}_simulated.txt"
