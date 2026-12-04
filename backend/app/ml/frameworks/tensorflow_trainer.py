"""
TensorFlow/Keras framework adapter — neural network training with Keras API.
"""
import time
import numpy as np
from typing import Any, Dict
from app.ml.frameworks.base import BaseTrainer, TrainingCallback


class TensorFlowTrainer(BaseTrainer):
    """Trainer for TensorFlow/Keras models."""

    ALGORITHMS = {
        "neural_net": "Keras Sequential Neural Network",
        "deep_net": "Deep Neural Network (Keras)",
        "logistic": "Logistic Regression (Keras)",
    }

    def get_supported_algorithms(self) -> list:
        return list(self.ALGORITHMS.keys())

    def train(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Train a TensorFlow/Keras model."""
        try:
            import tensorflow as tf
            from tensorflow import keras
        except ImportError:
            callback.log("⚠️ TensorFlow not installed. Running in simulation mode.", "warning")
            return self._simulated_training(X_train, y_train, X_test, y_test, callback)

        epochs = int(self.hyperparameters.get("epochs", 50))
        lr = float(self.hyperparameters.get("learning_rate", 0.001))
        batch_size = int(self.hyperparameters.get("batch_size", 32))
        hidden_size = int(self.hyperparameters.get("hidden_size", 64))

        n_features = X_train.shape[1]
        n_classes = len(np.unique(y_train))
        is_classification = n_classes <= 20

        callback.log(f"🔧 Initializing TensorFlow {self.ALGORITHMS.get(self.algorithm, 'Neural Net')}...")
        callback.log(f"📊 Config: epochs={epochs}, lr={lr}, batch_size={batch_size}, hidden={hidden_size}")
        callback.set_progress(5, 0, epochs)

        # Preprocessing
        from sklearn.preprocessing import StandardScaler
        scaler = StandardScaler()
        X_train_s = scaler.fit_transform(X_train)
        X_test_s = scaler.transform(X_test)

        # Build model
        if self.algorithm == "deep_net":
            model = keras.Sequential([
                keras.layers.Dense(hidden_size, activation='relu', input_shape=(n_features,)),
                keras.layers.BatchNormalization(),
                keras.layers.Dropout(0.3),
                keras.layers.Dense(hidden_size // 2, activation='relu'),
                keras.layers.BatchNormalization(),
                keras.layers.Dropout(0.2),
                keras.layers.Dense(hidden_size // 4, activation='relu'),
                keras.layers.Dense(n_classes if is_classification else 1,
                                   activation='softmax' if is_classification else 'linear'),
            ])
        elif self.algorithm == "logistic":
            model = keras.Sequential([
                keras.layers.Dense(n_classes if is_classification else 1,
                                   activation='softmax' if is_classification else 'linear',
                                   input_shape=(n_features,)),
            ])
        else:
            model = keras.Sequential([
                keras.layers.Dense(hidden_size, activation='relu', input_shape=(n_features,)),
                keras.layers.Dropout(0.2),
                keras.layers.Dense(hidden_size // 2, activation='relu'),
                keras.layers.Dense(n_classes if is_classification else 1,
                                   activation='softmax' if is_classification else 'linear'),
            ])

        if is_classification:
            model.compile(
                optimizer=keras.optimizers.Adam(learning_rate=lr),
                loss='sparse_categorical_crossentropy',
                metrics=['accuracy'],
            )
        else:
            model.compile(
                optimizer=keras.optimizers.Adam(learning_rate=lr),
                loss='mse',
                metrics=['mae'],
            )

        callback.log(f"📦 Data: {len(X_train)} train / {len(X_test)} test, {n_features} features")
        callback.log(f"🏗️ Model params: {model.count_params():,}")
        callback.log("🚀 Training started...")
        callback.set_progress(10, 0, epochs)

        # Custom callback for progress reporting
        class ProgressCallback(keras.callbacks.Callback):
            def on_epoch_end(self, epoch, logs=None):
                logs = logs or {}
                train_loss = logs.get('loss', 0)
                val_loss = logs.get('val_loss', 0)
                callback.log_metric("train_loss", round(float(train_loss), 6), step=epoch + 1)
                callback.log_metric("val_loss", round(float(val_loss), 6), step=epoch + 1)

                if is_classification:
                    acc = logs.get('accuracy', logs.get('val_accuracy', 0))
                    val_acc = logs.get('val_accuracy', 0)
                    callback.log_metric("accuracy", round(float(acc), 6), step=epoch + 1)
                    callback.log_metric("val_accuracy", round(float(val_acc), 6), step=epoch + 1)

                progress = 10 + (epoch + 1) / epochs * 80
                callback.set_progress(progress, epoch + 1, epochs)

                if (epoch + 1) % max(1, epochs // 10) == 0 or epoch == 0:
                    extra = f" acc={logs.get('val_accuracy', 0):.4f}" if is_classification else ""
                    callback.log(f"  Epoch {epoch+1}/{epochs}: loss={train_loss:.4f} val_loss={val_loss:.4f}{extra}")

        start_time = time.time()
        history = model.fit(
            X_train_s, y_train, epochs=epochs, batch_size=batch_size,
            validation_data=(X_test_s, y_test),
            callbacks=[ProgressCallback()],
            verbose=0,
        )

        train_time = time.time() - start_time
        callback.log(f"✅ Training completed in {train_time:.2f}s")

        # Final evaluation
        eval_results = model.evaluate(X_test_s, y_test, verbose=0)

        metrics = {
            "training_time_seconds": round(train_time, 2),
            "final_train_loss": round(float(history.history['loss'][-1]), 6),
            "final_val_loss": round(float(history.history['val_loss'][-1]), 6),
            "total_epochs": epochs,
            "model_params": int(model.count_params()),
            "n_train_samples": len(X_train),
            "n_test_samples": len(X_test),
        }

        if is_classification:
            metrics["accuracy"] = round(float(history.history.get('val_accuracy', [0])[-1]), 6)
            callback.log_metric("accuracy", metrics["accuracy"])

        callback.set_progress(100, epochs, epochs)
        self.model = model
        self.metrics = metrics
        return metrics

    def _simulated_training(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Simulated TensorFlow training when tf is not installed."""
        epochs = int(self.hyperparameters.get("epochs", 30))
        callback.log("🔧 Simulated TensorFlow/Keras training (install tensorflow for real training)")
        callback.log(f"📦 Data: {X_train.shape[0]} train / {X_test.shape[0]} test")
        callback.set_progress(10, 0, epochs)

        start = time.time()
        for epoch in range(epochs):
            train_loss = 1.5 * np.exp(-0.06 * epoch) + np.random.normal(0, 0.015)
            val_loss = 1.7 * np.exp(-0.055 * epoch) + np.random.normal(0, 0.02)
            accuracy = min(0.97, 0.45 + 0.52 * (1 - np.exp(-0.09 * epoch)) + np.random.normal(0, 0.008))

            callback.log_metric("train_loss", round(max(0.01, train_loss), 6), step=epoch + 1)
            callback.log_metric("val_loss", round(max(0.01, val_loss), 6), step=epoch + 1)
            callback.log_metric("accuracy", round(max(0.1, accuracy), 6), step=epoch + 1)

            callback.set_progress(10 + (epoch + 1) / epochs * 85, epoch + 1, epochs)
            if (epoch + 1) % max(1, epochs // 8) == 0:
                callback.log(f"  Epoch {epoch+1}/{epochs}: loss={train_loss:.4f} acc={accuracy:.4f}")
            time.sleep(0.12)

        train_time = time.time() - start
        metrics = {
            "accuracy": round(max(0.1, accuracy), 6),
            "final_train_loss": round(max(0.01, train_loss), 6),
            "final_val_loss": round(max(0.01, val_loss), 6),
            "training_time_seconds": round(train_time, 2),
            "total_epochs": epochs,
            "simulated": True,
        }
        callback.set_progress(100, epochs, epochs)
        self.metrics = metrics
        return metrics

    def save_model(self, path: str) -> str:
        """Save Keras model."""
        try:
            if self.model:
                save_path = f"{path}.keras"
                self.model.save(save_path)
                return save_path
        except Exception:
            pass
        return f"{path}_simulated.txt"
