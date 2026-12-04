"""
Data Drift Detection Engine
───────────────────────────
Statistical algorithms for detecting dataset shift and covariate drift
between baseline training data and live inference production streams.

Techniques:
  1. Kolmogorov-Smirnov (KS) Two-Sample Test: Non-parametric test for continuous variables.
  2. Population Stability Index (PSI): Bin-wise divergence metric widely used in production MLOps.
  3. Wasserstein Distance (Earth Mover's Distance): Minimum cost to transform one distribution into the other.
  4. Descriptive Statistics & Quantile shifts (Mean, Std, Median, IQR, Skewness).
"""
import numpy as np
from scipy import stats
from typing import List, Dict, Any, Tuple, Optional
import math


def compute_summary_stats(arr: np.ndarray) -> Dict[str, float]:
    """Compute summary statistics for a 1D array of values."""
    if len(arr) == 0:
        return {"mean": 0.0, "std": 0.0, "min": 0.0, "max": 0.0, "median": 0.0, "p25": 0.0, "p75": 0.0}
    clean = arr[~np.isnan(arr)]
    if len(clean) == 0:
        return {"mean": 0.0, "std": 0.0, "min": 0.0, "max": 0.0, "median": 0.0, "p25": 0.0, "p75": 0.0}

    return {
        "mean": float(np.mean(clean)),
        "std": float(np.std(clean)),
        "min": float(np.min(clean)),
        "max": float(np.max(clean)),
        "median": float(np.median(clean)),
        "p25": float(np.percentile(clean, 25)),
        "p75": float(np.percentile(clean, 75)),
    }


def compute_psi(baseline: np.ndarray, target: np.ndarray, num_bins: int = 10) -> float:
    """
    Compute Population Stability Index (PSI).
    PSI = sum((actual% - expected%) * ln(actual% / expected%))
    Interpretation:
      - PSI < 0.1: No significant shift
      - 0.1 <= PSI < 0.25: Moderate shift
      - PSI >= 0.25: Significant drift
    """
    if len(baseline) == 0 or len(target) == 0:
        return 0.0

    b_clean = baseline[~np.isnan(baseline)]
    t_clean = target[~np.isnan(target)]
    if len(b_clean) < 2 or len(t_clean) < 2:
        return 0.0

    # Determine quantile bins from baseline
    quantiles = np.linspace(0, 100, num_bins + 1)
    bin_edges = np.percentile(b_clean, quantiles)
    # Ensure unique edges
    bin_edges = np.unique(bin_edges)
    if len(bin_edges) <= 2:
        # Fallback to linear spacing
        min_v = min(np.min(b_clean), np.min(t_clean))
        max_v = max(np.max(b_clean), np.max(t_clean))
        if min_v == max_v:
            return 0.0
        bin_edges = np.linspace(min_v - 1e-5, max_v + 1e-5, num_bins + 1)
    else:
        bin_edges[0] -= 1e-5
        bin_edges[-1] += 1e-5

    b_counts, _ = np.histogram(b_clean, bins=bin_edges)
    t_counts, _ = np.histogram(t_clean, bins=bin_edges)

    # Avoid division by zero with small smoothing epsilon
    b_pct = (b_counts + 1e-4) / (np.sum(b_counts) + 1e-4 * len(b_counts))
    t_pct = (t_counts + 1e-4) / (np.sum(t_counts) + 1e-4 * len(t_counts))

    psi = np.sum((t_pct - b_pct) * np.log(t_pct / b_pct))
    return float(max(0.0, psi))


def compute_distribution_bins(
    baseline: np.ndarray, target: np.ndarray, num_bins: int = 15
) -> List[Dict[str, Any]]:
    """
    Generate unified aligned histogram bins for baseline vs target distributions.
    Returns array of { bin_label, bin_start, bin_end, baseline_count, target_count, baseline_pct, target_pct }
    """
    if len(baseline) == 0 or len(target) == 0:
        return []

    b_clean = baseline[~np.isnan(baseline)]
    t_clean = target[~np.isnan(target)]
    if len(b_clean) == 0 or len(t_clean) == 0:
        return []

    min_val = min(float(np.min(b_clean)), float(np.min(t_clean)))
    max_val = max(float(np.max(b_clean)), float(np.max(t_clean)))

    if min_val == max_val:
        min_val -= 1.0
        max_val += 1.0

    bins = np.linspace(min_val, max_val, num_bins + 1)
    b_counts, _ = np.histogram(b_clean, bins=bins)
    t_counts, _ = np.histogram(t_clean, bins=bins)

    total_b = max(1, int(np.sum(b_counts)))
    total_t = max(1, int(np.sum(t_counts)))

    res = []
    for i in range(num_bins):
        start = float(bins[i])
        end = float(bins[i + 1])
        b_c = int(b_counts[i])
        t_c = int(t_counts[i])
        res.append({
            "bin_label": f"{start:.2f}-{end:.2f}",
            "bin_center": round((start + end) / 2, 3),
            "bin_start": round(start, 3),
            "bin_end": round(end, 3),
            "baseline_count": b_c,
            "target_count": t_c,
            "baseline_pct": round((b_c / total_b) * 100, 2),
            "target_pct": round((t_c / total_t) * 100, 2),
        })
    return res


def compute_feature_drift(
    feature_name: str,
    baseline_vals: np.ndarray,
    target_vals: np.ndarray,
    p_value_threshold: float = 0.05,
    psi_threshold: float = 0.20,
) -> Dict[str, Any]:
    """
    Run full statistical battery for one feature.
    """
    b_clean = baseline_vals[~np.isnan(baseline_vals)]
    t_clean = target_vals[~np.isnan(target_vals)]

    b_stats = compute_summary_stats(b_clean)
    t_stats = compute_summary_stats(t_clean)

    # 1. KS-Test
    ks_stat, ks_pval = 0.0, 1.0
    if len(b_clean) > 0 and len(t_clean) > 0:
        res = stats.ks_2samp(b_clean, t_clean)
        ks_stat = float(res.statistic)
        ks_pval = float(res.pvalue)

    # 2. Wasserstein Distance
    wasserstein_dist = 0.0
    if len(b_clean) > 0 and len(t_clean) > 0:
        wasserstein_dist = float(stats.wasserstein_distance(b_clean, t_clean))

    # 3. PSI
    psi = compute_psi(b_clean, t_clean)

    # 4. Normalized Drift Score (0.0 to 1.0)
    # Combines KS stat and scaled PSI
    norm_psi = min(1.0, psi / 0.5)
    drift_score = min(1.0, 0.5 * ks_stat + 0.5 * norm_psi)

    # Status classification
    if psi >= psi_threshold or (ks_pval < p_value_threshold and ks_stat > 0.25):
        status = "drifted"
        severity = "critical" if psi >= 0.35 or ks_stat > 0.45 else "high"
    elif psi >= 0.10 or (ks_pval < 0.10 and ks_stat > 0.15):
        status = "warning"
        severity = "moderate"
    else:
        status = "stable"
        severity = "low"

    # Distribution histogram
    bins = compute_distribution_bins(b_clean, t_clean, num_bins=12)

    return {
        "feature_name": feature_name,
        "status": status,
        "severity": severity,
        "drift_score": round(drift_score * 100, 1),
        "is_drifted": status == "drifted",
        "has_warning": status == "warning",
        "ks_statistic": round(ks_stat, 4),
        "ks_pvalue": round(ks_pval, 6),
        "psi": round(psi, 4),
        "wasserstein_distance": round(wasserstein_dist, 4),
        "baseline_stats": b_stats,
        "target_stats": t_stats,
        "distribution_bins": bins,
    }


def get_default_dataset_features(dataset_name: str) -> Tuple[List[str], np.ndarray]:
    """Retrieve canonical dataset features & data matrix for baseline."""
    name = (dataset_name or "iris").lower()
    if name == "iris":
        from sklearn.datasets import load_iris
        d = load_iris()
        names = ["sepal length (cm)", "sepal width (cm)", "petal length (cm)", "petal width (cm)"]
        return names, d.data
    elif name == "wine":
        from sklearn.datasets import load_wine
        d = load_wine()
        names = list(d.feature_names)
        return names, d.data
    elif name == "breast_cancer":
        from sklearn.datasets import load_breast_cancer
        d = load_breast_cancer()
        names = list(d.feature_names)[:8]  # top 8 features
        return names, d.data[:, :8]
    elif name == "diabetes":
        from sklearn.datasets import load_diabetes
        d = load_diabetes()
        names = list(d.feature_names)
        return names, d.data
    elif name == "california_housing":
        from sklearn.datasets import fetch_california_housing
        d = fetch_california_housing()
        names = list(d.feature_names)
        return names, d.data
    elif name == "digits":
        from sklearn.datasets import load_digits
        d = load_digits()
        names = [f"pixel_{i}" for i in range(16)]
        return names, d.data[:, :16]
    else:
        # Fallback to iris
        from sklearn.datasets import load_iris
        d = load_iris()
        names = ["sepal length (cm)", "sepal width (cm)", "petal length (cm)", "petal width (cm)"]
        return names, d.data


def generate_drifted_data(
    baseline_data: np.ndarray,
    drift_type: str = "none",
    severity: float = 0.5,
    sample_count: int = 150,
    seed: Optional[int] = None,
) -> np.ndarray:
    """
    Generate synthetic live production data from baseline with realistic drift patterns:
      - 'none': Normal production variance (no significant drift)
      - 'mean_shift': Covariate shift — shifts feature means by (severity * std)
      - 'variance_increase': Data spread widening (e.g. sensor noise, seasonal fluctuation)
      - 'outlier_spike': Extreme values injected (e.g. corrupted upstream data)
      - 'skew_shift': Asymmetric distribution deformation
    """
    rng = np.random.default_rng(seed)
    n_rows, n_cols = baseline_data.shape

    # Sample with replacement
    indices = rng.choice(n_rows, size=sample_count, replace=True)
    sampled = baseline_data[indices].astype(float).copy()

    means = np.mean(baseline_data, axis=0)
    stds = np.std(baseline_data, axis=0)
    stds = np.where(stds == 0, 1.0, stds)

    if drift_type == "none":
        # Add small natural noise
        noise = rng.normal(0, 0.05 * stds, size=sampled.shape)
        return np.clip(sampled + noise, a_min=0, a_max=None)

    elif drift_type == "mean_shift":
        # Shift selective features heavily (features 0 and 2 for example)
        shift_vector = np.zeros(n_cols)
        drift_indices = [0, min(2, n_cols - 1)]
        for idx in drift_indices:
            shift_vector[idx] = (1.2 + 0.8 * severity) * stds[idx]
        sampled += shift_vector + rng.normal(0, 0.1 * stds, size=sampled.shape)

    elif drift_type == "variance_increase":
        # Scale variance up
        scale_factors = np.ones(n_cols)
        for idx in range(0, n_cols, 2):
            scale_factors[idx] = 1.0 + (1.5 * severity)
        for j in range(n_cols):
            sampled[:, j] = means[j] + (sampled[:, j] - means[j]) * scale_factors[j] + rng.normal(0, 0.15 * stds[j], size=sample_count)

    elif drift_type == "outlier_spike":
        # Inject 15-25% extreme outliers
        n_outliers = int(sample_count * (0.15 + 0.15 * severity))
        outlier_rows = rng.choice(sample_count, size=n_outliers, replace=False)
        for row in outlier_rows:
            col = rng.integers(0, n_cols)
            sampled[row, col] = means[col] + (3.5 + 2.0 * severity) * stds[col]

    elif drift_type == "skew_shift":
        # Square or exponential transform on key feature
        target_col = min(2, n_cols - 1)
        normalized = (sampled[:, target_col] - np.min(sampled[:, target_col])) / (np.max(sampled[:, target_col]) - np.min(sampled[:, target_col]) + 1e-6)
        sampled[:, target_col] = means[target_col] + (normalized ** (0.2 + 0.3 * (1 - severity))) * 2.0 * stds[target_col]

    return sampled
