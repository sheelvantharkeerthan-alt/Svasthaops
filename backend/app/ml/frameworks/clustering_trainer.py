"""
Clustering framework adapter — KMeans, DBSCAN, Agglomerative, Gaussian Mixture.
"""
import time
import numpy as np
from typing import Any, Dict
from app.ml.frameworks.base import BaseTrainer, TrainingCallback


class ClusteringTrainer(BaseTrainer):
    """Trainer for clustering algorithms (unsupervised learning)."""

    ALGORITHMS = {
        "kmeans":           "K-Means Clustering",
        "dbscan":           "DBSCAN (Density-Based)",
        "agglomerative":    "Agglomerative Clustering",
        "gaussian_mixture": "Gaussian Mixture Model",
        "spectral":         "Spectral Clustering",
        "birch":            "BIRCH Clustering",
    }

    def get_supported_algorithms(self) -> list:
        return list(self.ALGORITHMS.keys())

    def _create_model(self):
        from sklearn.cluster import (
            KMeans, DBSCAN, AgglomerativeClustering,
            SpectralClustering, Birch
        )
        from sklearn.mixture import GaussianMixture

        import inspect
        algo_map = {
            "kmeans":           KMeans,
            "dbscan":           DBSCAN,
            "agglomerative":    AgglomerativeClustering,
            "gaussian_mixture": GaussianMixture,
            "spectral":         SpectralClustering,
            "birch":            Birch,
        }

        cls = algo_map.get(self.algorithm)
        if cls is None:
            raise ValueError(f"Unknown clustering algorithm: {self.algorithm}")

        valid_params = set(inspect.signature(cls.__init__).parameters.keys()) - {"self"}
        filtered = {k: v for k, v in self.hyperparameters.items() if k in valid_params}
        return cls(**filtered)

    def train(self, X_train, y_train, X_test, y_test, callback: TrainingCallback) -> Dict[str, Any]:
        """Fit clustering model and compute evaluation metrics."""
        callback.log(f"🔧 Initializing {self.ALGORITHMS.get(self.algorithm, self.algorithm)}...")
        callback.set_progress(5, 0, 4)

        # Preprocessing — scale features
        from sklearn.preprocessing import StandardScaler
        scaler = StandardScaler()
        # Clustering uses all data (no train/test split needed)
        import numpy as _np
        X_all = _np.vstack([X_train, X_test])
        X_scaled = scaler.fit_transform(X_all)
        callback.log(f"📦 Data: {X_all.shape[0]} total samples, {X_all.shape[1]} features")
        callback.log(f"📊 Hyperparameters: {self.hyperparameters or 'defaults'}")
        callback.set_progress(15, 1, 4)

        # Fit model
        callback.log("🚀 Fitting clustering model...")
        start = time.time()
        self.model = self._create_model()

        # Simulate step-by-step progress for algorithms that support it
        if self.algorithm == "kmeans":
            n_init = int(self.hyperparameters.get("n_init", 10))
            n_clusters = int(self.hyperparameters.get("n_clusters", 3))
            callback.log(f"  n_clusters={n_clusters}, n_init={n_init}")

            from sklearn.cluster import KMeans
            best_inertia = float('inf')
            for i in range(min(n_init, 5)):
                km = KMeans(n_clusters=n_clusters, n_init=1, random_state=i * 7)
                km.fit(X_scaled)
                if km.inertia_ < best_inertia:
                    best_inertia = km.inertia_
                    self.model = km
                progress = 15 + (i + 1) / min(n_init, 5) * 50
                callback.set_progress(progress, i + 1, min(n_init, 5))
                callback.log_metric("inertia", round(float(km.inertia_), 4), step=i + 1)
                callback.log(f"  Init {i+1}: inertia={km.inertia_:.2f}")
                time.sleep(0.2)

            labels = self.model.labels_
        else:
            self.model.fit(X_scaled)
            labels = self.model.labels_ if hasattr(self.model, "labels_") else self.model.predict(X_scaled)
            callback.set_progress(65, 2, 4)

        train_time = time.time() - start
        callback.log(f"✅ Fitting completed in {train_time:.2f}s")
        callback.set_progress(75, 3, 4)

        # Evaluation metrics
        callback.log("📈 Computing evaluation metrics...")
        n_clusters_found = len(set(labels)) - (1 if -1 in labels else 0)
        n_noise = int(_np.sum(labels == -1)) if -1 in labels else 0
        callback.log(f"  Clusters found: {n_clusters_found} | Noise points: {n_noise}")

        metrics: Dict[str, Any] = {
            "n_clusters_found": n_clusters_found,
            "n_samples": int(X_all.shape[0]),
            "n_features": int(X_all.shape[1]),
            "training_time_seconds": round(train_time, 2),
            "noise_points": n_noise,
        }

        if n_clusters_found >= 2:
            from sklearn.metrics import silhouette_score, davies_bouldin_score, calinski_harabasz_score
            valid_mask = labels != -1
            X_valid = X_scaled[valid_mask]
            labels_valid = labels[valid_mask]

            if len(set(labels_valid)) >= 2:
                sil = silhouette_score(X_valid, labels_valid, sample_size=min(2000, len(X_valid)))
                db = davies_bouldin_score(X_valid, labels_valid)
                ch = calinski_harabasz_score(X_valid, labels_valid)

                metrics["silhouette_score"] = round(float(sil), 6)
                metrics["davies_bouldin_score"] = round(float(db), 6)
                metrics["calinski_harabasz_score"] = round(float(ch), 4)

                callback.log_metric("silhouette_score", metrics["silhouette_score"])
                callback.log_metric("davies_bouldin_score", metrics["davies_bouldin_score"])
                callback.log_metric("calinski_harabasz_score", metrics["calinski_harabasz_score"])

                callback.log(f"  Silhouette: {sil:.4f} (↑ better, max 1.0)")
                callback.log(f"  Davies-Bouldin: {db:.4f} (↓ better)")
                callback.log(f"  Calinski-Harabasz: {ch:.2f} (↑ better)")

        if hasattr(self.model, "inertia_"):
            metrics["inertia"] = round(float(self.model.inertia_), 4)
            callback.log_metric("inertia", metrics["inertia"])

        # Cluster size distribution
        from collections import Counter
        sizes = Counter(int(l) for l in labels if l != -1)
        metrics["cluster_sizes"] = dict(sorted(sizes.items()))
        callback.log(f"  Cluster sizes: { {k: v for k, v in list(sizes.items())[:8]} }")

        callback.log_metric("n_clusters_found", float(n_clusters_found))
        callback.log_metric("training_time", metrics["training_time_seconds"])

        callback.set_progress(100, 4, 4)
        callback.log("🎉 Clustering complete!")
        self.metrics = metrics
        return metrics

    def save_model(self, path: str) -> str:
        if self.model is None:
            raise ValueError("No fitted model to save")
        import joblib
        save_path = f"{path}_clustering.joblib"
        joblib.dump(self.model, save_path)
        return save_path
