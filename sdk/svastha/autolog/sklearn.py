"""
SvasthaOps Python SDK — Scikit-Learn Autologging Module
"""
import os
import tempfile
import functools
from typing import Optional, Any


def _wrap_fit(cls, orig_fit, log_models, log_params, log_metrics, project_id):
    @functools.wraps(orig_fit)
    def patched_fit(self, X, y=None, **fit_params):
        import svastha

        # Obtain or initialize active run
        active_run = svastha.get_active_run()
        created_run = False
        if not active_run:
            proj = project_id or os.environ.get("SVASTHA_PROJECT_ID") or "default_project"
            est_name = self.__class__.__name__
            active_run = svastha.init(
                project_id=proj,
                run_name=f"Sklearn-{est_name}",
                tags=["sklearn", "autolog"],
            )
            created_run = True

        # 1. Log Hyperparameters
        if log_params and hasattr(self, "get_params"):
            try:
                params = self.get_params(deep=False)
                filtered_params = {
                    k: v for k, v in params.items()
                    if isinstance(v, (int, float, str, bool)) or v is None
                }
                active_run.log_params(filtered_params)
            except Exception as e:
                pass

        # 2. Execute original fit
        result = orig_fit(self, X, y, **fit_params)

        # 3. Log Metrics
        if log_metrics and hasattr(self, "score") and y is not None:
            try:
                score = self.score(X, y)
                metric_name = "r2_score" if getattr(self, "_estimator_type", None) == "regressor" else "train_accuracy"
                active_run.log({metric_name: float(score)}, step=0)
            except Exception:
                pass

        # 4. Save and Log Model Artifact
        if log_models:
            try:
                tmp_dir = tempfile.mkdtemp(prefix="svastha_sklearn_")
                model_path = os.path.join(tmp_dir, f"{self.__class__.__name__}.pkl")
                try:
                    import joblib
                    joblib.dump(self, model_path)
                except ImportError:
                    import pickle
                    with open(model_path, "wb") as f:
                        pickle.dump(self, f)

                active_run.log_artifact(
                    local_path=model_path,
                    artifact_type="model",
                    description=f"Auto-logged {self.__class__.__name__} Scikit-Learn Model"
                )
            except Exception:
                pass

        if created_run:
            active_run.finish(status="completed")

        return result

    return patched_fit


def autolog(
    log_models: bool = True,
    log_params: bool = True,
    log_metrics: bool = True,
    project_id: Optional[str] = None,
):
    """
    Enable automated parameter, metric, and model logging for Scikit-Learn estimators.
    """
    try:
        from sklearn.base import BaseEstimator
    except ImportError:
        print("[svastha.sklearn] Notice: scikit-learn is not installed in the current environment.")
        return

    # Patch all known subclasses of BaseEstimator that have a 'fit' method
    def patch_classes(cls):
        for sub in cls.__subclasses__():
            if hasattr(sub, "fit") and not getattr(sub.fit, "_svastha_patched", False):
                orig = sub.fit
                wrapped = _wrap_fit(sub, orig, log_models, log_params, log_metrics, project_id)
                wrapped._svastha_patched = True
                sub.fit = wrapped
            patch_classes(sub)

    patch_classes(BaseEstimator)
    print("✅ SvasthaOps Scikit-Learn autologging enabled.")
