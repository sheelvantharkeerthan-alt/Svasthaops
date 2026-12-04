import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity, AlertTriangle, CheckCircle, XCircle, RefreshCw,
  TrendingUp, Shield, Zap, Sparkles, Sliders, Play, RotateCcw,
  BarChart2, HelpCircle, ExternalLink, ArrowRight, Eye, ChevronRight,
  AlertOctagon, Info, Flame, Check,
} from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend, Cell,
} from 'recharts';
import Header from '../components/layout/Header';
import { driftAPI } from '../services/api';
import toast from 'react-hot-toast';

// ── Types ──────────────────────────────────────────────────────────────────
interface FeatureReport {
  feature_name: string;
  status: 'stable' | 'warning' | 'drifted';
  severity: 'low' | 'moderate' | 'high' | 'critical';
  drift_score: number;
  is_drifted: boolean;
  has_warning: boolean;
  ks_statistic: number;
  ks_pvalue: number;
  psi: number;
  wasserstein_distance: number;
  baseline_stats: { mean: number; std: number; min: number; max: number; median: number; p25: number; p75: number };
  target_stats: { mean: number; std: number; min: number; max: number; median: number; p25: number; p75: number };
  distribution_bins: Array<{
    bin_label: string;
    bin_center: number;
    bin_start: number;
    bin_end: number;
    baseline_count: number;
    target_count: number;
    baseline_pct: number;
    target_pct: number;
  }>;
}

interface DriftReport {
  deployment_id: string;
  deployment_name: string;
  model_name?: string;
  version_tag?: string;
  overall_status: 'stable' | 'warning' | 'drifted';
  dataset_drift_score: number;
  dataset_drift_pct: number;
  drifted_features_count: number;
  warning_features_count: number;
  total_features: number;
  baseline_samples: number;
  target_samples: number;
  current_drift_simulation: string;
  p_value_threshold: number;
  psi_threshold: number;
  features: FeatureReport[];
  recommendations: string[];
  evaluated_at: string;
}

interface MonitoredDep {
  id: string;
  name: string;
  model_name?: string;
  version_tag?: string;
  framework?: string;
  status: string;
  drift_summary?: {
    status: 'stable' | 'warning' | 'drifted';
    dataset_drift_score: number;
    drifted_features_count: number;
    warning_features_count: number;
    total_features: number;
    baseline_samples: number;
    target_samples: number;
    drift_type: string;
    last_evaluated: string;
  };
}

interface DriftOverview {
  total_monitored_deployments: number;
  drifted_deployments: number;
  warning_deployments: number;
  stable_deployments: number;
  avg_dataset_drift_score: number;
  total_features_tracked: number;
  total_drifted_features: number;
  active_drift_alerts_count: number;
}

// ── Scenario Presets ───────────────────────────────────────────────────────
const DRIFT_SCENARIOS = [
  { id: 'none', label: 'Normal Traffic', desc: 'Baseline distribution with minor natural noise (No Drift)' },
  { id: 'mean_shift', label: 'Mean / Concept Shift', desc: 'Upstream values shift by +35% (Covariate Drift)' },
  { id: 'variance_increase', label: 'Variance Expansion', desc: 'Sensor noise & standard deviation widen ×2.2' },
  { id: 'outlier_spike', label: 'Outlier Contamination', desc: '15-25% extreme anomalous spikes injected' },
  { id: 'skew_shift', label: 'Distribution Skew', desc: 'Asymmetric non-linear tail deformation' },
];

export default function DriftDetection() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedDep = searchParams.get('deployment');

  const [overview, setOverview] = useState<DriftOverview | null>(null);
  const [deployments, setDeployments] = useState<MonitoredDep[]>([]);
  const [selectedDepId, setSelectedDepId] = useState<string>('');
  const [report, setReport] = useState<DriftReport | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<FeatureReport | null>(null);
  const [featureDeepDive, setFeatureDeepDive] = useState<any>(null);

  const [pThreshold, setPThreshold] = useState(0.05);
  const [psiThreshold, setPsiThreshold] = useState(0.20);
  const [selectedScenario, setSelectedScenario] = useState('mean_shift');
  const [scenarioSeverity, setScenarioSeverity] = useState(0.6);

  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [viewMode, setViewMode] = useState<'histogram' | 'cdf'>('histogram');

  // ── Load Platform Overview & Deployments ─────────────────────────────────
  const loadPlatformData = useCallback(async () => {
    try {
      const [ovRes, depsRes] = await Promise.all([
        driftAPI.getOverview(),
        driftAPI.getDeployments(),
      ]);
      setOverview(ovRes.data);
      setDeployments(depsRes.data);

      if (depsRes.data.length > 0) {
        if (preselectedDep && depsRes.data.some((d: any) => d.id === preselectedDep)) {
          setSelectedDepId(preselectedDep);
        } else if (!selectedDepId) {
          setSelectedDepId(depsRes.data[0].id);
        }
      }
    } catch {
      toast.error('Failed to load drift detection overview');
    } finally {
      setLoading(false);
    }
  }, [preselectedDep, selectedDepId]);

  // ── Load Deployment Report ───────────────────────────────────────────────
  const loadReport = useCallback(async (depId: string) => {
    if (!depId) return;
    setReportLoading(true);
    try {
      const { data } = await driftAPI.getReport(depId, pThreshold, psiThreshold);
      setReport(data);
      if (data.features && data.features.length > 0) {
        // Keep selected feature or default to first drifted/first feature
        const currentName = selectedFeature?.feature_name;
        const matching = data.features.find((f: FeatureReport) => f.feature_name === currentName);
        const nextFeature = matching || data.features.find((f: FeatureReport) => f.is_drifted) || data.features[0];
        setSelectedFeature(nextFeature);
      }
    } catch {
      toast.error('Failed to load deployment drift report');
    } finally {
      setReportLoading(false);
    }
  }, [pThreshold, psiThreshold, selectedFeature?.feature_name]);

  // ── Load Single Feature Deep Dive ────────────────────────────────────────
  const loadDeepDive = useCallback(async (depId: string, featureName: string) => {
    if (!depId || !featureName) return;
    try {
      const { data } = await driftAPI.getFeatureDeepDive(depId, featureName);
      setFeatureDeepDive(data);
    } catch {}
  }, []);

  useEffect(() => {
    loadPlatformData();
  }, [loadPlatformData]);

  useEffect(() => {
    if (selectedDepId) {
      loadReport(selectedDepId);
    }
  }, [selectedDepId, loadReport]);

  useEffect(() => {
    if (selectedDepId && selectedFeature) {
      loadDeepDive(selectedDepId, selectedFeature.feature_name);
    }
  }, [selectedDepId, selectedFeature, loadDeepDive]);

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleSimulateScenario = async (type: string, severity = scenarioSeverity) => {
    if (!selectedDepId) return;
    setSimulating(true);
    try {
      const { data } = await driftAPI.simulateDrift(selectedDepId, {
        drift_type: type,
        severity,
        sample_count: 150,
      });
      setReport(data.report);
      if (data.report?.features?.length > 0) {
        setSelectedFeature(data.report.features[0]);
      }
      toast.success(`Injected scenario: ${type}`);
      loadPlatformData();
    } catch {
      toast.error('Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  const handleTriggerCheck = async () => {
    if (!selectedDepId) return;
    setReportLoading(true);
    try {
      const { data } = await driftAPI.checkDrift(selectedDepId);
      setReport(data);
      toast.success('Data drift analysis updated');
      loadPlatformData();
    } catch {
      toast.error('Failed to re-check drift');
    } finally {
      setReportLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    if (status === 'drifted') return 'text-red-400 bg-red-500/10 border-red-500/30';
    if (status === 'warning') return 'text-amber-400 bg-amber-500/10 border-amber-500/30';
    return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  };

  const getStatusBadge = (status: string) => {
    if (status === 'drifted') return <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-red-500/15 text-red-300 border border-red-500/30">Drifted</span>;
    if (status === 'warning') return <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">Warning</span>;
    return <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Stable</span>;
  };

  // Custom Recharts tooltip
  const CustomDistributionTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div className="glass-card p-3 border border-white/10 shadow-2xl text-xs space-y-1">
        <p className="font-mono text-white/50 mb-1 border-b border-white/[0.06] pb-1">Bin: {label}</p>
        <div className="flex items-center justify-between gap-4">
          <span className="text-cyan-400 flex items-center gap-1.5 font-medium">
            <span className="w-2 h-2 rounded-full bg-cyan-400" /> Training (Baseline):
          </span>
          <span className="font-mono text-white/80">{payload[0]?.value}% ({payload[0]?.payload?.baseline_count} samples)</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-purple-400 flex items-center gap-1.5 font-medium">
            <span className="w-2 h-2 rounded-full bg-purple-400" /> Live Production:
          </span>
          <span className="font-mono text-white/80">{payload[1]?.value}% ({payload[1]?.payload?.target_count} samples)</span>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div>
        <Header title="Data Drift Detection" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="pb-12">
      <Header
        title="Data Drift Detection"
        subtitle="Detect covariate shifts and statistical distribution drift between training baseline and live production data"
      />

      <div className="p-8 space-y-6 animate-fade-in max-w-[1600px] mx-auto">

        {/* ── Top Ribbon KPI Cards ── */}
        {overview && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'Monitored Deployments',
                value: overview.total_monitored_deployments,
                color: 'text-white/80',
                sub: 'Active live models',
                icon: Activity,
              },
              {
                label: 'Drifted Deployments',
                value: overview.drifted_deployments,
                color: overview.drifted_deployments > 0 ? 'text-red-400' : 'text-emerald-400',
                sub: overview.drifted_deployments > 0 ? 'Action required' : 'All healthy',
                icon: AlertTriangle,
              },
              {
                label: 'Warning Status',
                value: overview.warning_deployments,
                color: overview.warning_deployments > 0 ? 'text-amber-400' : 'text-white/40',
                sub: 'Moderate shift',
                icon: Sliders,
              },
              {
                label: 'Avg Dataset Drift',
                value: `${overview.avg_dataset_drift_score}%`,
                color: overview.avg_dataset_drift_score > 40 ? 'text-red-400' : overview.avg_dataset_drift_score > 20 ? 'text-amber-400' : 'text-emerald-400',
                sub: 'Platform average',
                icon: TrendingUp,
              },
              {
                label: 'Drifted Features',
                value: `${overview.total_drifted_features} / ${overview.total_features_tracked}`,
                color: overview.total_drifted_features > 0 ? 'text-purple-400' : 'text-white/40',
                sub: 'Total tracked',
                icon: BarChart2,
              },
              {
                label: 'Active Drift Alerts',
                value: overview.active_drift_alerts_count,
                color: overview.active_drift_alerts_count > 0 ? 'text-red-400 animate-pulse' : 'text-white/30',
                sub: 'Incident triggers',
                icon: Flame,
              },
            ].map((c, i) => (
              <div key={i} className="glass-card p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-white/35 font-medium">{c.label}</span>
                  <c.icon size={14} className="text-white/20" />
                </div>
                <div className="mt-3">
                  <p className={`text-2xl font-bold font-mono ${c.color}`}>{c.value}</p>
                  <p className="text-[10px] text-white/25 mt-0.5">{c.sub}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Deployment Selection Bar ── */}
        <div className="glass-card p-4 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-semibold text-white/40 uppercase tracking-wider">Select Deployment:</span>
            {deployments.length === 0 ? (
              <span className="text-xs text-white/30">No active deployments found. Deploy a model first.</span>
            ) : (
              deployments.map((d) => {
                const isSel = d.id === selectedDepId;
                const status = d.drift_summary?.status || 'stable';
                return (
                  <button
                    key={d.id}
                    onClick={() => setSelectedDepId(d.id)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all border
                      ${isSel
                        ? 'bg-blue-500/15 text-blue-300 border-blue-500/35 shadow-lg shadow-blue-500/10'
                        : 'bg-white/[0.03] text-white/50 border-white/[0.06] hover:bg-white/[0.06] hover:text-white/80'
                      }`}
                  >
                    <div className={`w-2 h-2 rounded-full ${status === 'drifted' ? 'bg-red-400' : status === 'warning' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                    <span className="font-semibold">{d.name}</span>
                    <span className="text-[10px] text-white/30 font-mono">v{d.version_tag}</span>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleTriggerCheck}
              disabled={reportLoading || !selectedDepId}
              className="btn-ghost text-xs flex items-center gap-1.5"
            >
              <RefreshCw size={12} className={reportLoading ? 'animate-spin' : ''} />
              Re-analyze Drift
            </button>
            <button
              onClick={() => navigate(`/playground?deployment=${selectedDepId}`)}
              disabled={!selectedDepId}
              className="btn-ghost text-xs text-purple-400 border-purple-500/20 hover:bg-purple-500/10 flex items-center gap-1.5"
            >
              <Play size={11} />
              Send Live Requests
            </button>
          </div>
        </div>

        {/* ── Interactive Drift Scenario Studio ── */}
        <div className="glass-card p-5 border border-purple-500/20 bg-gradient-to-r from-purple-500/[0.03] via-blue-500/[0.02] to-transparent">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/25 flex items-center justify-center">
                <Sparkles size={14} className="text-purple-400" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white/80">Interactive Drift Simulation Studio</h3>
                <p className="text-[11px] text-white/35">Inject simulated production covariate shifts to verify alert triggers and visual metrics</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-white/40">Severity: {(scenarioSeverity * 100).toFixed(0)}%</span>
                <input
                  type="range"
                  min="0.2"
                  max="1.0"
                  step="0.1"
                  value={scenarioSeverity}
                  onChange={(e) => setScenarioSeverity(parseFloat(e.target.value))}
                  className="w-24 accent-purple-500 h-1.5 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <button
                onClick={() => handleSimulateScenario('none', 0.1)}
                disabled={simulating || !selectedDepId}
                className="px-3 py-1.5 rounded-xl bg-white/[0.04] text-white/50 hover:bg-white/[0.08] hover:text-white/80 text-xs font-medium border border-white/[0.06] flex items-center gap-1.5 transition-all"
              >
                <RotateCcw size={11} /> Reset to Normal
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {DRIFT_SCENARIOS.map((sc) => {
              const isCurrent = report?.current_drift_simulation === sc.id;
              return (
                <button
                  key={sc.id}
                  onClick={() => {
                    setSelectedScenario(sc.id);
                    handleSimulateScenario(sc.id);
                  }}
                  disabled={simulating || !selectedDepId}
                  className={`p-3 rounded-xl text-left transition-all border ${
                    isCurrent
                      ? 'bg-purple-500/20 border-purple-500/40 shadow-md shadow-purple-500/10'
                      : 'bg-black/20 border-white/[0.05] hover:bg-white/[0.04] hover:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs font-bold ${isCurrent ? 'text-purple-300' : 'text-white/70'}`}>{sc.label}</span>
                    {isCurrent && <Check size={12} className="text-purple-400" />}
                  </div>
                  <p className="text-[10px] text-white/30 leading-relaxed">{sc.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {reportLoading ? (
          <div className="h-96 flex items-center justify-center">
            <div className="flex flex-col items-center gap-3 text-white/40">
              <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
              <span className="text-xs">Computing Kolmogorov-Smirnov &amp; PSI statistics…</span>
            </div>
          </div>
        ) : report ? (
          <>
            {/* ── Deployment Drift Summary Dashboard ── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              {/* Status & Gauge Card */}
              <div className="glass-card p-6 flex flex-col justify-between space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-white/40 uppercase tracking-wider">Overall Dataset Status</span>
                    {getStatusBadge(report.overall_status)}
                  </div>
                  <h3 className="text-lg font-bold text-white/90">{report.deployment_name}</h3>
                  <p className="text-xs text-white/30 font-mono">{report.model_name} · v{report.version_tag}</p>
                </div>

                <div className="flex items-center justify-center gap-6 py-2">
                  {/* Radial score progress */}
                  <div className="relative w-32 h-32 flex items-center justify-center">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                      <circle cx={50} cy={50} r={40} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={9} />
                      <circle
                        cx={50} cy={50} r={40} fill="none"
                        stroke={report.dataset_drift_score > 40 ? '#ef4444' : report.dataset_drift_score > 20 ? '#f59e0b' : '#10b981'}
                        strokeWidth={9}
                        strokeDasharray={`${(report.dataset_drift_score / 100) * 2 * Math.PI * 40} ${2 * Math.PI * 40}`}
                        strokeLinecap="round"
                        style={{ transition: 'stroke-dasharray 1s ease' }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-2xl font-black font-mono text-white/90">{report.dataset_drift_score}%</span>
                      <span className="text-[9px] text-white/30 uppercase tracking-wider font-semibold">Drift Score</span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <span className="text-[10px] text-white/30 uppercase tracking-wider">Drifted Ratio</span>
                      <p className="text-lg font-bold font-mono text-white/80">
                        {report.drifted_features_count} / {report.total_features} <span className="text-xs text-white/30 font-normal">features</span>
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-white/30 uppercase tracking-wider">Sample Sizes</span>
                      <p className="text-xs font-mono text-white/60">
                        <span className="text-cyan-400">{report.baseline_samples} base</span> · <span className="text-purple-400">{report.target_samples} live</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Threshold tuning */}
                <div className="pt-4 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/35">KS p-value Threshold (α):</span>
                    <span className="font-mono font-semibold text-white/70">{pThreshold}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/35">PSI Threshold (drift):</span>
                    <span className="font-mono font-semibold text-white/70">{psiThreshold}</span>
                  </div>
                </div>
              </div>

              {/* Automated Insights & Recommendations */}
              <div className="lg:col-span-2 glass-card p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Shield size={16} className={report.overall_status === 'drifted' ? 'text-red-400' : 'text-emerald-400'} />
                    <h3 className="text-sm font-semibold text-white/80 uppercase tracking-wider">Automated Drift Insights &amp; Diagnostics</h3>
                  </div>

                  <div className="space-y-2.5">
                    {report.recommendations.map((rec, idx) => (
                      <div
                        key={idx}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border text-xs leading-relaxed ${
                          idx === 0 && report.overall_status === 'drifted'
                            ? 'bg-red-500/[0.06] border-red-500/25 text-red-200'
                            : idx === 0 && report.overall_status === 'warning'
                            ? 'bg-amber-500/[0.06] border-amber-500/25 text-amber-200'
                            : 'bg-black/20 border-white/[0.05] text-white/60'
                        }`}
                      >
                        <Info size={14} className="flex-shrink-0 mt-0.5 text-white/40" />
                        <span>{rec}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-3">
                  <span className="text-[11px] text-white/30">
                    Last evaluated: {new Date(report.evaluated_at).toLocaleTimeString()}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => navigate('/retraining')}
                      className="btn-gradient text-xs px-4 py-2 flex items-center gap-1.5"
                    >
                      <RotateCcw size={12} /> Retrain with Live Data
                    </button>
                    <button
                      onClick={() => navigate('/monitoring')}
                      className="btn-ghost text-xs flex items-center gap-1"
                    >
                      View Live Telemetry <ArrowRight size={11} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Per-Feature Drift Metrics Table ── */}
            <div className="glass-card overflow-hidden">
              <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white/80">Feature Drift Statistical Battery</h3>
                  <p className="text-[11px] text-white/35">Two-sample Kolmogorov-Smirnov Test, Population Stability Index (PSI), and Wasserstein Distance</p>
                </div>
                <span className="text-xs text-white/30 font-mono">
                  {report.features.length} Features Tracked
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-white/[0.04] bg-white/[0.01]">
                      {['Feature', 'Status', 'Drift Score', 'KS p-value', 'KS Stat (D)', 'PSI Score', 'Wasserstein Dist', 'Baseline μ ± σ', 'Live μ ± σ', 'Action'].map((h) => (
                        <th key={h} className="px-4 py-3 text-[10px] font-semibold text-white/30 uppercase tracking-wider font-mono">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.03]">
                    {report.features.map((f) => {
                      const isSelected = selectedFeature?.feature_name === f.feature_name;
                      return (
                        <tr
                          key={f.feature_name}
                          onClick={() => setSelectedFeature(f)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-500/[0.08] hover:bg-blue-500/[0.12]'
                              : 'hover:bg-white/[0.02]'
                          }`}
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <div className={`w-1.5 h-1.5 rounded-full ${f.is_drifted ? 'bg-red-400' : f.has_warning ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                              <span className="text-xs font-medium text-white/80 font-mono">{f.feature_name}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">{getStatusBadge(f.status)}</td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${f.is_drifted ? 'bg-red-400' : f.has_warning ? 'bg-amber-400' : 'bg-emerald-400'}`}
                                  style={{ width: `${Math.min(100, f.drift_score)}%` }}
                                />
                              </div>
                              <span className="text-xs font-mono font-medium text-white/70">{f.drift_score}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs">
                            <span className={f.ks_pvalue < pThreshold ? 'text-red-400 font-bold' : 'text-white/60'}>
                              {f.ks_pvalue < 0.0001 ? '< 0.0001' : f.ks_pvalue.toFixed(4)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-white/60">{f.ks_statistic.toFixed(3)}</td>
                          <td className="px-4 py-3.5 font-mono text-xs">
                            <span
                              className={`px-1.5 py-0.5 rounded ${
                                f.psi >= psiThreshold
                                  ? 'bg-red-500/15 text-red-300 font-bold'
                                  : f.psi >= 0.1
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {f.psi.toFixed(4)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-white/60">{f.wasserstein_distance.toFixed(3)}</td>
                          <td className="px-4 py-3.5 font-mono text-xs text-cyan-300/80">
                            {f.baseline_stats.mean.toFixed(2)} ± {f.baseline_stats.std.toFixed(2)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-purple-300/80">
                            {f.target_stats.mean.toFixed(2)} ± {f.target_stats.std.toFixed(2)}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedFeature(f);
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-all ${
                                isSelected
                                  ? 'bg-blue-500 text-white'
                                  : 'bg-white/[0.05] text-white/40 hover:bg-white/10 hover:text-white/70'
                              }`}
                            >
                              <Eye size={11} /> Inspect
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* ── Feature Distribution Visualizer ── */}
            {selectedFeature && (
              <div className="glass-card p-6 space-y-6">
                <div className="flex items-center justify-between flex-wrap gap-4 border-b border-white/[0.06] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
                      <BarChart2 size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white/90 font-mono">{selectedFeature.feature_name}</h3>
                        {getStatusBadge(selectedFeature.status)}
                      </div>
                      <p className="text-xs text-white/35 mt-0.5">
                        Distribution Overlay: Training Baseline ({report.baseline_samples} samples) vs Live Production ({report.target_samples} samples)
                      </p>
                    </div>
                  </div>

                  {/* Feature toggle chips & view mode */}
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex bg-black/20 p-0.5 rounded-xl border border-white/[0.06]">
                      <button
                        onClick={() => setViewMode('histogram')}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                          viewMode === 'histogram' ? 'bg-blue-500 text-white' : 'text-white/40 hover:text-white/70'
                        }`}
                      >
                        Histogram Overlay
                      </button>
                      <button
                        onClick={() => setViewMode('cdf')}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                          viewMode === 'cdf' ? 'bg-blue-500 text-white' : 'text-white/40 hover:text-white/70'
                        }`}
                      >
                        CDF Curves
                      </button>
                    </div>
                  </div>
                </div>

                {/* Main Distribution Chart */}
                <div className="h-72 w-full">
                  {viewMode === 'histogram' ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={selectedFeature.distribution_bins} margin={{ top: 10, right: 10, bottom: 20, left: -10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                        <XAxis
                          dataKey="bin_label"
                          tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10, fontFamily: 'monospace' }}
                          interval="preserveStartEnd"
                          tickLine={false}
                          axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
                        />
                        <YAxis
                          unit="%"
                          tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10, fontFamily: 'monospace' }}
                          tickLine={false}
                          axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
                        />
                        <Tooltip content={<CustomDistributionTooltip />} />
                        <Legend
                          verticalAlign="top"
                          align="right"
                          iconType="circle"
                          iconSize={8}
                          formatter={(v) => <span className="text-xs text-white/50 font-medium">{v}</span>}
                        />
                        <Bar
                          name="Training Baseline"
                          dataKey="baseline_pct"
                          fill="#06b6d4"
                          fillOpacity={0.65}
                          radius={[3, 3, 0, 0]}
                        />
                        <Bar
                          name="Live Production"
                          dataKey="target_pct"
                          fill="#c084fc"
                          fillOpacity={0.75}
                          radius={[3, 3, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={featureDeepDive?.cdf_curve || []} margin={{ top: 10, right: 10, bottom: 20, left: -10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                        <XAxis
                          dataKey="val"
                          tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10, fontFamily: 'monospace' }}
                          tickLine={false}
                          axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
                        />
                        <YAxis
                          domain={[0, 1]}
                          tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10, fontFamily: 'monospace' }}
                          tickLine={false}
                          axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload?.length) return null;
                            return (
                              <div className="glass-card p-3 text-xs space-y-1">
                                <p className="text-white/40 font-mono">Value: {label}</p>
                                <p className="text-cyan-300 font-mono">Baseline CDF: {payload[0]?.value}</p>
                                <p className="text-purple-300 font-mono">Live CDF: {payload[1]?.value}</p>
                              </div>
                            );
                          }}
                        />
                        <Legend verticalAlign="top" align="right" />
                        <Line
                          type="monotone"
                          dataKey="baseline_cdf"
                          name="Baseline CDF"
                          stroke="#06b6d4"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="target_cdf"
                          name="Live Target CDF"
                          stroke="#c084fc"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>

                {/* Statistical Quantile & Summary Table */}
                <div className="grid grid-cols-2 md:grid-cols-7 gap-3 pt-2">
                  {[
                    { label: 'Mean (μ)', base: selectedFeature.baseline_stats.mean, target: selectedFeature.target_stats.mean },
                    { label: 'Std Dev (σ)', base: selectedFeature.baseline_stats.std, target: selectedFeature.target_stats.std },
                    { label: 'Min', base: selectedFeature.baseline_stats.min, target: selectedFeature.target_stats.min },
                    { label: '25th %', base: selectedFeature.baseline_stats.p25, target: selectedFeature.target_stats.p25 },
                    { label: 'Median', base: selectedFeature.baseline_stats.median, target: selectedFeature.target_stats.median },
                    { label: '75th %', base: selectedFeature.baseline_stats.p75, target: selectedFeature.target_stats.p75 },
                    { label: 'Max', base: selectedFeature.baseline_stats.max, target: selectedFeature.target_stats.max },
                  ].map((stat) => {
                    const diff = stat.target - stat.base;
                    const diffPct = stat.base !== 0 ? (diff / stat.base) * 100 : 0;
                    return (
                      <div key={stat.label} className="p-3 rounded-xl bg-black/20 border border-white/[0.04]">
                        <span className="text-[10px] text-white/30 uppercase tracking-wider font-semibold">{stat.label}</span>
                        <div className="mt-2 space-y-0.5">
                          <p className="text-xs font-mono text-cyan-300">Base: {stat.base.toFixed(2)}</p>
                          <p className="text-xs font-mono text-purple-300">Live: {stat.target.toFixed(2)}</p>
                          <p className={`text-[10px] font-mono font-medium ${Math.abs(diffPct) > 15 ? 'text-red-400' : 'text-white/30'}`}>
                            Δ {diff >= 0 ? '+' : ''}{diff.toFixed(2)} ({diffPct.toFixed(0)}%)
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="glass-card p-12 text-center space-y-3">
            <Sliders size={32} className="text-white/15 mx-auto" />
            <p className="text-sm text-white/40">Select a deployed model to compute data drift</p>
          </div>
        )}
      </div>
    </div>
  );
}
