"""
Scikit-learn framework adapter — supports classification and regression algorithms.
"""
import time
import numpy as np
import joblib
from typing import Any, Dict
from app.ml.frameworks.base import BaseTrainer, TrainingCallback


class SklearnTrainer(BaseTrainer):
    """Trainer for scikit-learn models."""

    ALGORITHMS = {
        # Classification
        "random_forest": "RandomForestClassifier",
        "logistic_regression": "LogisticRegression",
        "svm": "SVC",
        "gradient_boosting": "GradientBoostingClassifier",
        "knn": "KNeighborsClassifier",
        "decision_tree": "DecisionTreeClassifier",
        "naive_bayes": "GaussianNB",
        "mlp": "MLPClassifier",
        # Regression
        "linear_regression": "LinearRegression",
        "ridge": "Ridge",
        "lasso": "Lasso",
        "svr": "SVR",
        "random_forest_regressor": "RandomForestRegressor",
        "gradient_boosting_regressor": "GradientBoostingRegressor",
    }

    REGRESSION_ALGOS = {"linear_regression", "ridge", "lasso", "svr", "random_forest_regressor", "gradient_boosting_regressor"}

    def get_supported_algorithms(self) -> list:
        return list(self.ALGORITHMS.keys())

    def _create_model(self, is_classification: bool):
        """Instantiate the sklearn model with hyperparameters."""
        from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier, RandomForestRegressor, GradientBoostingRegressor
        from sklearn.linear_model import LogisticRegression, LinearRegression, Ridge, Lasso
        from sklearn.svm import SVC, SVR
        from sklearn.neighbors import KNeighborsClassifier
        from sklearn.tree import DecisionTreeClassifier
        from sklearn.naive_bayes import GaussianNB
        from sklearn.neural_network import MLPClassifier

        algo_map = {
            "random_forest": RandomForestClassifier,
            "logistic_regression": LogisticRegression,
            "svm": SVC,
            "gradient_boosting": GradientBoostingClassifier,
            "knn": KNeighborsClassifier,
            "decision_tree": DecisionTreeClassifier,
            "naive_bayes": GaussianNB,
            "mlp": MLPClassifier,
            "linear_regression": LinearRegression,
            "ridge": Ridge,
            "lasso": Lasso,
            "svr": SVR,
            "random_forest_regressor": RandomForestRegressor,
            "gradient_boosting_regressor": GradientBoostingRegressor,
        }

        cls = algo_map.get(self.algorithm)
        if cls is None:
            raise ValueError(f"Unknown algorithm: {self.algorithm}. Supported: {list(algo_map.keys())}")

        # Filter hyperparameters to only valid ones for this model
        import inspect
        valid_params = set(inspect.signature(cls.__init__).parameters.keys()) - {"self"}
        filtered_params = {k: v for k, v in self.hyperparameters.items() if k in valid_params}

        return cls(**filtered_params)

    def train(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Train an sklearn model with progress reporting."""
        is_classification = self.algorithm not in self.REGRESSION_ALGOS

        callback.log(f"🔧 Initializing {self.ALGORITHMS.get(self.algorithm, self.algorithm)}...")
        callback.set_progress(5, 0, 3)

        # Step 1: Create model
        self.model = self._create_model(is_classification)
        callback.log(f"📊 Hyperparameters: {self.hyperparameters or 'defaults'}")
        callback.set_progress(10, 0, 3)

        # Step 2: Preprocessing
        callback.log(f"📦 Data: {X_train.shape[0]} train / {X_test.shape[0]} test samples, {X_train.shape[1]} features")
        from sklearn.preprocessing import StandardScaler
        scaler = StandardScaler()
        X_train_scaled = scaler.fit_transform(X_train)
        X_test_scaled = scaler.transform(X_test)
        callback.set_progress(20, 1, 3)
        callback.log("✅ Data preprocessed (StandardScaler)")

        # Step 3: Training
        callback.log("🚀 Training started...")
        start_time = time.time()

        # For iterative models, simulate epoch-like progress
        if hasattr(self.model, 'n_estimators'):
            n_est = getattr(self.model, 'n_estimators', 100)
            # Train incrementally using warm_start
            self.model.set_params(warm_start=True)
            steps = min(n_est, 10)
            step_size = max(1, n_est // steps)

            for step_idx in range(steps):
                current_n = min((step_idx + 1) * step_size, n_est)
                self.model.set_params(n_estimators=current_n)
                self.model.fit(X_train_scaled, y_train)

                # Log intermediate metrics
                train_score = self.model.score(X_train_scaled, y_train)
                test_score = self.model.score(X_test_scaled, y_test)

                callback.log_metric("train_score", round(train_score, 6), step=step_idx + 1)
                callback.log_metric("test_score", round(test_score, 6), step=step_idx + 1)
                callback.log_metric("n_estimators", current_n, step=step_idx + 1)

                progress = 20 + (step_idx + 1) / steps * 60
                callback.set_progress(progress, step_idx + 1, steps)
                callback.log(f"  Step {step_idx + 1}/{steps}: train={train_score:.4f} test={test_score:.4f} (n_estimators={current_n})")

                time.sleep(0.3)  # Small delay for UI streaming

        elif hasattr(self.model, 'max_iter'):
            # For iterative solvers, train with increasing max_iter
            max_iter = getattr(self.model, 'max_iter', 100)
            steps = min(max_iter, 8)
            step_size = max(1, max_iter // steps)

            for step_idx in range(steps):
                current_iter = min((step_idx + 1) * step_size, max_iter)
                self.model.set_params(max_iter=current_iter)
                try:
                    self.model.fit(X_train_scaled, y_train)
                except Exception:
                    self.model.fit(X_train_scaled, y_train)

                train_score = self.model.score(X_train_scaled, y_train)
                test_score = self.model.score(X_test_scaled, y_test)

                callback.log_metric("train_score", round(train_score, 6), step=step_idx + 1)
                callback.log_metric("test_score", round(test_score, 6), step=step_idx + 1)

                progress = 20 + (step_idx + 1) / steps * 60
                callback.set_progress(progress, step_idx + 1, steps)
                callback.log(f"  Step {step_idx + 1}/{steps}: train={train_score:.4f} test={test_score:.4f}")

                time.sleep(0.2)
        else:
            # Single-shot training
            callback.set_progress(50, 1, 3)
            self.model.fit(X_train_scaled, y_train)
            callback.set_progress(70, 2, 3)

        train_time = time.time() - start_time
        callback.log(f"✅ Training completed in {train_time:.2f}s")
        callback.set_progress(85, 2, 3)

        # Step 4: Evaluation
        callback.log("📈 Evaluating model...")
        train_score = self.model.score(X_train_scaled, y_train)
        test_score = self.model.score(X_test_scaled, y_test)

        metrics = {
            "train_score": round(train_score, 6),
            "test_score": round(test_score, 6),
            "training_time_seconds": round(train_time, 2),
            "n_train_samples": X_train.shape[0],
            "n_test_samples": X_test.shape[0],
            "n_features": X_train.shape[1],
        }

        if is_classification:
            from sklearn.metrics import (
                accuracy_score, precision_score, recall_score,
                f1_score, confusion_matrix, roc_auc_score, classification_report
            )
            y_pred = self.model.predict(X_test_scaled)
            classes = np.unique(y_test)
            is_binary = len(classes) == 2
            avg = "binary" if is_binary else "weighted"

            metrics["accuracy"]  = round(float(accuracy_score(y_test, y_pred)), 6)
            metrics["precision"] = round(float(precision_score(y_test, y_pred, average=avg, zero_division=0)), 6)
            metrics["recall"]    = round(float(recall_score(y_test, y_pred, average=avg, zero_division=0)), 6)
            metrics["f1_score"]  = round(float(f1_score(y_test, y_pred, average=avg, zero_division=0)), 6)

            # ROC-AUC — requires probability estimates
            try:
                if hasattr(self.model, "predict_proba"):
                    y_prob = self.model.predict_proba(X_test_scaled)
                    if is_binary:
                        roc = roc_auc_score(y_test, y_prob[:, 1])
                    else:
                        roc = roc_auc_score(y_test, y_prob, multi_class="ovr", average="weighted")
                    metrics["roc_auc"] = round(float(roc), 6)
                elif hasattr(self.model, "decision_function"):
                    df = self.model.decision_function(X_test_scaled)
                    if is_binary:
                        roc = roc_auc_score(y_test, df)
                    else:
                        from sklearn.preprocessing import label_binarize
                        y_bin = label_binarize(y_test, classes=classes)
                        roc = roc_auc_score(y_bin, df, multi_class="ovr", average="weighted")
                    metrics["roc_auc"] = round(float(roc), 6)
            except Exception as roc_err:
                callback.log(f"  ROC-AUC skipped: {roc_err}", "warning")

            # Per-class precision / recall / f1
            per_class_p = precision_score(y_test, y_pred, average=None, zero_division=0)
            per_class_r = recall_score(y_test, y_pred, average=None, zero_division=0)
            per_class_f = f1_score(y_test, y_pred, average=None, zero_division=0)
            metrics["per_class"] = {
                str(cls): {
                    "precision": round(float(per_class_p[i]), 4),
                    "recall":    round(float(per_class_r[i]), 4),
                    "f1":        round(float(per_class_f[i]), 4),
                }
                for i, cls in enumerate(classes)
            }

            # Confusion matrix (serialisable)
            cm = confusion_matrix(y_test, y_pred)
            metrics["confusion_matrix"] = cm.tolist()
            metrics["class_labels"] = [str(c) for c in classes]

            # Log key scalars
            for key_m in ["accuracy", "precision", "recall", "f1_score", "roc_auc"]:
                if key_m in metrics:
                    callback.log_metric(key_m, metrics[key_m])

            callback.log(f"  accuracy={metrics['accuracy']:.4f}  precision={metrics['precision']:.4f}"
                         f"  recall={metrics['recall']:.4f}  f1={metrics['f1_score']:.4f}"
                         + (f"  roc_auc={metrics.get('roc_auc', 0):.4f}" if "roc_auc" in metrics else ""))

        else:
            from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score, explained_variance_score
            y_pred = self.model.predict(X_test_scaled)
            metrics["mse"]                = round(float(mean_squared_error(y_test, y_pred)), 6)
            metrics["rmse"]               = round(float(np.sqrt(metrics["mse"])), 6)
            metrics["mae"]                = round(float(mean_absolute_error(y_test, y_pred)), 6)
            metrics["r2_score"]           = round(float(r2_score(y_test, y_pred)), 6)
            metrics["explained_variance"] = round(float(explained_variance_score(y_test, y_pred)), 6)

            for key_m in ["mse", "rmse", "mae", "r2_score", "explained_variance"]:
                callback.log_metric(key_m, metrics[key_m])

            callback.log(f"  r2={metrics['r2_score']:.4f}  rmse={metrics['rmse']:.4f}"
                         f"  mae={metrics['mae']:.4f}  mse={metrics['mse']:.4f}")

        callback.log_metric("training_time", metrics["training_time_seconds"])
        callback.log(f"📊 Final results complete — {len(metrics)} metrics recorded")
        callback.set_progress(100, 3, 3)
        self.metrics = metrics
        return metrics


    def save_model(self, path: str) -> str:
        """Save sklearn model using joblib."""
        if self.model is None:
            raise ValueError("No trained model to save")
        save_path = f"{path}.joblib"
        joblib.dump(self.model, save_path)
        return save_path
