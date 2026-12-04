import { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis,
  BarChart, Bar, Cell,
} from 'recharts';
import {
  GitCompareArrows, Plus, X, FlaskConical, ChevronDown, ChevronUp,
  Search, Sliders, Layers, Cpu, Activity, Clock, Check, ArrowLeft,
  Filter, Eye, EyeOff, Sparkles, Trophy, GitBranch, HardDrive, Hash
} from 'lucide-react';
import Header from '../components/layout/Header';
import StatusBadge from '../components/common/StatusBadge';
import { experimentsAPI, trainingAPI } from '../services/api';
import toast from 'react-hot-toast';

const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#06b6d4', '#84cc16'];

export interface ComparisonRun {
  id: string;
  run_id?: string;
  name: string;
  status: string;
  entry_point?: string;
  params: Record<string, any>;
  metrics: Record<string, any>;
  metric_history: Record<string, Array<{ step: number; value: number; epoch?: number; timestamp?: string }>>;
  environment?: {
    compute_tier?: string;
    python_version?: string;
    cuda_driver?: string;
    packages_count?: number;
  };
  code_version?: string;
  tags?: string[];
  duration?: number | null;
  created_at?: string | null;
}

export interface ComparisonData {
  experiments: ComparisonRun[];
  metric_keys: string[];
  param_keys: string[];
  param_diff?: Record<string, { all_same: boolean; values: Record<string, any> }>;
  metric_deltas?: Record<string, {
    min: number;
    max: number;
    delta: number;
    best_run_id: string;
    best_value: number;
    is_lower_better: boolean;
  }>;
  environment_diff?: Record<string, Record<string, string>>;
}

export default function ExperimentComparison() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [availableRuns, setAvailableRuns] = useState<any[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<ComparisonData | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchingList, setFetchingList] = useState(true);
  const [activeSection, setActiveSection] = useState<'overview' | 'curves' | 'params' | 'environment' | 'radar'>('overview');

  // Curve controls
  const [selectedCurveMetric, setSelectedCurveMetric] = useState<string>('');
  
  // Param diff controls
  const [onlyDiffParams, setOnlyDiffParams] = useState(false);

  // Search in selector
  const [runSearch, setRunSearch] = useState('');

  // 1. Load available runs on mount
  useEffect(() => {
    experimentsAPI.getRuns('all')
      .then(({ data }) => {
        setAvailableRuns(data || []);
      })
      .catch(() => {
        // Fallback to legacy
        experimentsAPI.getAll()
          .then(({ data }) => setAvailableRuns(data || []))
          .catch(() => toast.error('Failed to load runs catalog'));
      })
      .finally(() => setFetchingList(false));
  }, []);

  // 2. Auto-ingest IDs from URL query params
  useEffect(() => {
    const rawIds = searchParams.get('ids') || searchParams.get('run_ids');
    if (rawIds) {
      const parsed = rawIds.split(',').map(s => s.trim()).filter(Boolean);
      if (parsed.length >= 2) {
        setSelected(parsed);
        executeCompare(parsed);
      } else if (parsed.length === 1) {
        setSelected(parsed);
      }
    }
  }, [searchParams]);

  const executeCompare = useCallback(async (idsToCompare: string[]) => {
    if (idsToCompare.length < 2) {
      toast.error('Select at least 2 experiment runs to compare');
      return;
    }
    setLoading(true);
    try {
      // Primary: Phase 8 unified endpoint
      const { data } = await experimentsAPI.compareRuns('all', idsToCompare);
      setResult(data);
      if (data.metric_keys && data.metric_keys.length > 0) {
        setSelectedCurveMetric(data.metric_keys[0]);
      }
    } catch (err: any) {
      // Fallback: trainingAPI.compareExperiments
      try {
        const { data } = await trainingAPI.compareExperiments(idsToCompare);
        setResult(data);
        if (data.metric_keys && data.metric_keys.length > 0) {
          setSelectedCurveMetric(data.metric_keys[0]);
        }
      } catch (fErr: any) {
        toast.error(err.response?.data?.detail || fErr.response?.data?.detail || 'Comparison failed');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = prev.includes(id)
        ? prev.filter(x => x !== id)
        : prev.length < 10
        ? [...prev, id]
        : prev;

      // Update URL search query
      if (next.length > 0) {
        setSearchParams({ ids: next.join(',') });
      } else {
        setSearchParams({});
      }
      return next;
    });
  };

  const handleManualCompare = () => {
    executeCompare(selected);
  };

  const filteredRuns = useMemo(() => {
    if (!runSearch.trim()) return availableRuns;
    const q = runSearch.toLowerCase();
    return availableRuns.filter(r =>
      (r.name || '').toLowerCase().includes(q) ||
      (r.run_id || r.id || '').toLowerCase().includes(q) ||
      (r.entry_point || '').toLowerCase().includes(q) ||
      (r.tags || []).some((t: string) => t.toLowerCase().includes(q))
    );
  }, [availableRuns, runSearch]);

  // Build combined chart data for selected curve metric
  const multiRunCurveData = useMemo(() => {
    if (!result || !selectedCurveMetric) return [];
    const stepMap: Record<number, Record<string, any>> = {};

    result.experiments.forEach(exp => {
      const history = exp.metric_history[selectedCurveMetric] || [];
      history.forEach(pt => {
        const s = pt.step ?? 0;
        if (!stepMap[s]) {
          stepMap[s] = { step: s };
        }
        stepMap[s][exp.name] = pt.value;
      });
    });

    return Object.values(stepMap).sort((a, b) => a.step - b.step);
  }, [result, selectedCurveMetric]);

  return (
    <div>
      <Header
        title="Multi-Run Experiment Diff & Comparison"
        subtitle="Cross-compare metrics, hyperparameters, environment snapshots, and aligned loss/accuracy curves"
      />

      <div className="p-8 animate-fade-in space-y-6">
        {/* Top Control Bar & Run Picker */}
        <div className="glass-card p-5 space-y-4 shadow-xl border border-white/10">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white/90 flex items-center gap-2">
                <GitCompareArrows size={16} className="text-blue-400" />
                Select Experiment Runs
              </h3>
              <p className="text-xs text-white/40 mt-0.5">
                Pick 2–10 runs from your project workspaces or SDK runs to compare side-by-side
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-white/50">
                {selected.length} / 10 selected
              </span>
              <button
                onClick={handleManualCompare}
                disabled={selected.length < 2 || loading}
                className="btn-gradient text-xs px-4 py-2 flex items-center gap-2 disabled:opacity-40"
              >
                {loading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Diffing Runs…
                  </>
                ) : (
                  <>
                    <GitCompareArrows size={14} /> Compare Selected ({selected.length})
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Quick Filter Search */}
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              value={runSearch}
              onChange={(e) => setRunSearch(e.target.value)}
              placeholder="Search runs by name, run_id, entrypoint, or #tag..."
              className="glass-input pl-8 pr-3 py-1.5 text-xs w-full"
            />
          </div>

          {/* Runs Chips Selector */}
          {fetchingList ? (
            <div className="flex items-center justify-center h-20">
              <div className="w-5 h-5 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
            </div>
          ) : filteredRuns.length === 0 ? (
            <p className="text-xs text-white/30 text-center py-4 font-mono">No matching runs found in catalog</p>
          ) : (
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-1">
              {filteredRuns.map((r) => {
                const rId = r.run_id || r.id;
                const isSelected = selected.includes(rId);
                const colorIdx = selected.indexOf(rId);

                return (
                  <button
                    key={rId}
                    type="button"
                    onClick={() => toggleSelect(rId)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-mono transition-all border ${
                      isSelected
                        ? 'border-transparent text-white font-bold shadow-md'
                        : 'bg-white/[0.03] text-white/50 border-white/10 hover:bg-white/[0.06] hover:text-white'
                    }`}
                    style={
                      isSelected
                        ? {
                            backgroundColor: `${PALETTE[colorIdx % PALETTE.length]}25`,
                            borderColor: `${PALETTE[colorIdx % PALETTE.length]}60`,
                            color: PALETTE[colorIdx % PALETTE.length],
                          }
                        : {}
                    }
                  >
                    <FlaskConical size={11} />
                    <span className="truncate max-w-[140px]">{r.name || rId}</span>
                    {isSelected && <X size={10} className="ml-0.5" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Comparison Results */}
        {result && result.experiments && result.experiments.length >= 2 && (
          <div className="space-y-6">
            {/* Active Runs Badge Strip */}
            <div className="flex flex-wrap items-center gap-3">
              {result.experiments.map((exp, i) => {
                const color = PALETTE[i % PALETTE.length];
                return (
                  <div
                    key={exp.id}
                    className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl text-xs font-mono border"
                    style={{ background: `${color}12`, borderColor: `${color}35` }}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
                    <strong style={{ color }}>{exp.name}</strong>
                    <span className="text-white/30 text-[10px]">({exp.id.slice(0, 14)})</span>
                    {exp.duration && <span className="text-white/40">· {exp.duration.toFixed(1)}s</span>}
                  </div>
                );
              })}
            </div>

            {/* Navigation Tabs */}
            <div className="flex gap-1.5 p-1 bg-white/[0.03] border border-white/10 rounded-xl w-fit overflow-x-auto">
              {(
                [
                  { key: 'overview', label: 'Overview & Deltas' },
                  { key: 'curves', label: 'Multi-Run Curves' },
                  { key: 'params', label: 'Hyperparameter Diff' },
                  { key: 'environment', label: 'Environment & Hardware' },
                  { key: 'radar', label: 'Multi-Metric Radar' },
                ] as const
              ).map(t => (
                <button
                  key={t.key}
                  onClick={() => setActiveSection(t.key)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    activeSection === t.key
                      ? 'bg-blue-500 text-white font-semibold shadow-md'
                      : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* ══════════ SECTION 1: OVERVIEW & DELTAS ══════════ */}
            {activeSection === 'overview' && (
              <div className="space-y-6">
                {/* Side-by-side run detail summary cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {result.experiments.map((exp, idx) => {
                    const color = PALETTE[idx % PALETTE.length];
                    return (
                      <div
                        key={exp.id}
                        className="glass-card p-5 space-y-4 border flex flex-col justify-between hover:border-white/20 transition-all"
                        style={{ borderTopColor: color, borderTopWidth: '3px' }}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-mono font-bold" style={{ color }}>
                              Run #{idx + 1}
                            </span>
                            <StatusBadge status={exp.status} />
                          </div>

                          <h4 className="text-sm font-semibold text-white/90 truncate">{exp.name}</h4>
                          <div className="flex items-center gap-2 text-[11px] font-mono text-white/40">
                            <span>ID: {exp.id}</span>
                          </div>

                          {/* Compute Tier & Code Version */}
                          <div className="flex items-center gap-2 pt-1">
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.03] border border-white/5 text-white/60 flex items-center gap-1">
                              <Cpu size={10} className="text-blue-400" />
                              {exp.environment?.compute_tier || 'cpu_small'}
                            </span>
                            {exp.code_version && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.03] border border-white/5 text-purple-300 flex items-center gap-1">
                                <GitBranch size={10} />
                                {exp.code_version.slice(0, 8)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Key Metrics Strip */}
                        <div className="space-y-1.5 pt-3 border-t border-white/[0.06]">
                          <span className="text-[10px] font-mono uppercase text-white/40 block">Final Metrics:</span>
                          <div className="grid grid-cols-2 gap-2">
                            {Object.entries(exp.metrics).slice(0, 4).map(([k, v]) => {
                              const deltaInfo = result.metric_deltas?.[k];
                              const isBest = deltaInfo?.best_run_id === exp.id;
                              const numVal = typeof v === 'number' ? v : typeof v?.last === 'number' ? v.last : null;

                              return (
                                <div
                                  key={k}
                                  className={`p-2 rounded-lg text-xs font-mono border ${
                                    isBest
                                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                                      : 'bg-white/[0.02] border-white/5 text-white/70'
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="text-[10px] text-white/40 truncate">{k}</span>
                                    {isBest && <Trophy size={10} className="text-amber-400 shrink-0" />}
                                  </div>
                                  <span className="font-bold text-sm block mt-0.5">
                                    {numVal !== null ? numVal.toFixed(4) : String(v)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <Link
                          to={`/experiments/${exp.id}`}
                          className="text-xs text-blue-400 hover:text-blue-300 flex items-center justify-end gap-1 pt-1 font-mono"
                        >
                          View Full Run Details →
                        </Link>
                      </div>
                    );
                  })}
                </div>

                {/* Metric Deltas Table */}
                {result.metric_deltas && Object.keys(result.metric_deltas).length > 0 && (
                  <div className="glass-card p-5 space-y-4">
                    <h3 className="text-sm font-semibold text-white/90 flex items-center gap-2">
                      <Activity size={15} className="text-emerald-400" />
                      Metric Variance &amp; Best-in-Class Delta
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-white/10">
                      <table className="glass-table w-full text-xs font-mono">
                        <thead>
                          <tr className="bg-white/[0.02] border-b border-white/10 text-white/50">
                            <th className="py-2.5 px-3 text-left">Metric Name</th>
                            <th className="py-2.5 px-3 text-left">Optimization Goal</th>
                            <th className="py-2.5 px-3 text-left">Min Value</th>
                            <th className="py-2.5 px-3 text-left">Max Value</th>
                            <th className="py-2.5 px-3 text-left">Delta (Max - Min)</th>
                            <th className="py-2.5 px-3 text-left">Top Performing Run</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.04]">
                          {Object.entries(result.metric_deltas).map(([mName, delta]) => {
                            const bestExp = result.experiments.find(e => e.id === delta.best_run_id);
                            return (
                              <tr key={mName} className="hover:bg-white/[0.02]">
                                <td className="py-2.5 px-3 font-semibold text-white/90">{mName}</td>
                                <td className="py-2.5 px-3 text-white/50">
                                  {delta.is_lower_better ? 'Minimize (Lower is better)' : 'Maximize (Higher is better)'}
                                </td>
                                <td className="py-2.5 px-3 text-white/70">{delta.min.toFixed(4)}</td>
                                <td className="py-2.5 px-3 text-white/70">{delta.max.toFixed(4)}</td>
                                <td className="py-2.5 px-3 font-bold text-blue-300">
                                  {delta.delta > 0 ? `+${delta.delta.toFixed(4)}` : '0.0000'}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                                    <Trophy size={11} className="text-amber-400" />
                                    {bestExp?.name || delta.best_run_id} ({delta.best_value.toFixed(4)})
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ══════════ SECTION 2: MULTI-RUN CURVES ══════════ */}
            {activeSection === 'curves' && (
              <div className="glass-card p-6 space-y-5">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white/90">Multi-Run Metric Trajectories</h3>
                    <p className="text-xs text-white/40">Compare step-level training convergence across selected runs</p>
                  </div>

                  {/* Metric Switcher */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-white/50">Metric:</span>
                    <select
                      value={selectedCurveMetric}
                      onChange={(e) => setSelectedCurveMetric(e.target.value)}
                      className="glass-select text-xs py-1.5 px-3 font-mono"
                    >
                      {result.metric_keys.map(k => (
                        <option key={k} value={k}>{k}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {multiRunCurveData.length === 0 ? (
                  <div className="text-center py-16 text-xs font-mono text-white/30">
                    No time-series history logged for metric &quot;{selectedCurveMetric}&quot; across selected runs.
                  </div>
                ) : (
                  <div className="h-96 w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={multiRunCurveData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                        <XAxis
                          dataKey="step"
                          stroke="rgba(255,255,255,0.3)"
                          tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }}
                          label={{ value: 'Training Step', position: 'insideBottom', offset: -5, fill: 'rgba(255,255,255,0.3)', fontSize: 10 }}
                        />
                        <YAxis
                          stroke="rgba(255,255,255,0.3)"
                          tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }}
                        />
                        <Tooltip
                          contentStyle={{
                            background: 'rgba(15, 23, 42, 0.95)',
                            borderColor: 'rgba(255,255,255,0.1)',
                            borderRadius: '0.75rem',
                            fontSize: '12px',
                            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
                          }}
                          formatter={(val: any, name: string) => [
                            typeof val === 'number' ? val.toFixed(4) : val,
                            name
                          ]}
                        />
                        <Legend wrapperStyle={{ paddingTop: 10, fontSize: 12 }} />
                        {result.experiments.map((exp, i) => (
                          <Line
                            key={exp.id}
                            type="monotone"
                            dataKey={exp.name}
                            stroke={PALETTE[i % PALETTE.length]}
                            strokeWidth={2.5}
                            dot={false}
                            activeDot={{ r: 5 }}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}

            {/* ══════════ SECTION 3: HYPERPARAMETER DIFF ══════════ */}
            {activeSection === 'params' && (
              <div className="glass-card p-0 overflow-hidden space-y-0">
                <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white/90">Hyperparameter Diffing Matrix</h3>
                    <p className="text-xs text-white/40 mt-0.5">
                      Highlighted cells indicate parameters that differ across configurations
                    </p>
                  </div>

                  <button
                    onClick={() => setOnlyDiffParams(!onlyDiffParams)}
                    className={`text-xs px-3 py-1.5 rounded-lg border font-mono transition-all flex items-center gap-1.5 ${
                      onlyDiffParams
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                        : 'bg-white/[0.02] border-white/10 text-white/50 hover:text-white'
                    }`}
                  >
                    <Sliders size={12} />
                    {onlyDiffParams ? 'Showing Only Differences' : 'Show All Parameters'}
                  </button>
                </div>

                <div className="p-6">
                  {result.param_keys.length === 0 ? (
                    <p className="text-xs text-white/30 font-mono text-center py-8">No hyperparameters recorded for selected runs.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-white/10">
                      <table className="glass-table w-full text-xs font-mono">
                        <thead>
                          <tr className="bg-white/[0.02] border-b border-white/10">
                            <th className="py-3 px-4 text-left text-white/50 w-56">Parameter Key</th>
                            {result.experiments.map((exp, idx) => (
                              <th
                                key={exp.id}
                                className="py-3 px-4 text-left font-semibold"
                                style={{ color: PALETTE[idx % PALETTE.length] }}
                              >
                                {exp.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.04]">
                          {result.param_keys
                            .filter(key => !onlyDiffParams || !(result.param_diff?.[key]?.all_same))
                            .map(key => {
                              const diffInfo = result.param_diff?.[key];
                              const isDiff = diffInfo && !diffInfo.all_same;

                              return (
                                <tr
                                  key={key}
                                  className={`hover:bg-white/[0.02] ${isDiff ? 'bg-amber-500/[0.03]' : ''}`}
                                >
                                  <td className="py-2.5 px-4 font-semibold text-white/80 flex items-center gap-1.5">
                                    {isDiff && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                                    <span>{key}</span>
                                  </td>
                                  {result.experiments.map(exp => {
                                    const val = exp.params[key];
                                    const strVal = val !== undefined && val !== null ? String(val) : '—';
                                    return (
                                      <td
                                        key={exp.id}
                                        className={`py-2.5 px-4 ${
                                          isDiff ? 'text-amber-200 font-bold bg-amber-500/5' : 'text-white/60'
                                        }`}
                                      >
                                        {strVal}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ══════════ SECTION 4: ENVIRONMENT & HARDWARE ══════════ */}
            {activeSection === 'environment' && (
              <div className="glass-card p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white/90 flex items-center gap-2">
                    <Cpu size={16} className="text-purple-400" />
                    Hardware &amp; Runtime Environment Matrix
                  </h3>
                  <p className="text-xs text-white/40 mt-0.5">
                    Compare compute resources, Python version, CUDA drivers, and package dependencies
                  </p>
                </div>

                <div className="overflow-x-auto rounded-xl border border-white/10">
                  <table className="glass-table w-full text-xs font-mono">
                    <thead>
                      <tr className="bg-white/[0.02] border-b border-white/10">
                        <th className="py-3 px-4 text-left text-white/50 w-56">Property</th>
                        {result.experiments.map((exp, idx) => (
                          <th
                            key={exp.id}
                            className="py-3 px-4 text-left font-semibold"
                            style={{ color: PALETTE[idx % PALETTE.length] }}
                          >
                            {exp.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      <tr className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 text-white/70 font-semibold">Compute Tier</td>
                        {result.experiments.map(exp => (
                          <td key={exp.id} className="py-2.5 px-4 text-white/90">
                            {exp.environment?.compute_tier || 'cpu_small'}
                          </td>
                        ))}
                      </tr>
                      <tr className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 text-white/70 font-semibold">Python Version</td>
                        {result.experiments.map(exp => (
                          <td key={exp.id} className="py-2.5 px-4 text-white/90">
                            {exp.environment?.python_version || '3.11'}
                          </td>
                        ))}
                      </tr>
                      <tr className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 text-white/70 font-semibold">CUDA Driver</td>
                        {result.experiments.map(exp => (
                          <td key={exp.id} className="py-2.5 px-4 text-white/90">
                            {exp.environment?.cuda_driver || 'None (CPU)'}
                          </td>
                        ))}
                      </tr>
                      <tr className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 text-white/70 font-semibold">Entry Point Script</td>
                        {result.experiments.map(exp => (
                          <td key={exp.id} className="py-2.5 px-4 text-blue-300">
                            {exp.entry_point || 'train.py'}
                          </td>
                        ))}
                      </tr>
                      <tr className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 text-white/70 font-semibold">Code Version / Commit</td>
                        {result.experiments.map(exp => (
                          <td key={exp.id} className="py-2.5 px-4 text-purple-300">
                            {exp.code_version ? exp.code_version.slice(0, 10) : 'Live Snapshot'}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ══════════ SECTION 5: MULTI-METRIC RADAR ══════════ */}
            {activeSection === 'radar' && (
              <div className="glass-card p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white/90">Multi-Metric Radar Trade-off</h3>
                  <p className="text-xs text-white/40 mt-0.5">
                    Multi-axial normalized metric comparison (1.0 = top performer across series)
                  </p>
                </div>

                {result.metric_keys.length < 3 ? (
                  <p className="text-xs text-white/30 text-center py-12 font-mono">
                    Need at least 3 distinct metrics to render a multi-axial radar chart.
                  </p>
                ) : (
                  <div className="h-80 w-full flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart
                        data={result.metric_keys.slice(0, 8).map(key => {
                          const vals = result.experiments.map(e => {
                            const v = e.metrics[key];
                            return typeof v === 'number' ? v : typeof v?.last === 'number' ? v.last : 0;
                          });
                          const maxVal = Math.max(...vals, 0.001);
                          const entry: Record<string, any> = { metric: key };
                          result.experiments.forEach(e => {
                            const val = typeof e.metrics[key] === 'number' ? e.metrics[key] : typeof e.metrics[key]?.last === 'number' ? e.metrics[key].last : 0;
                            entry[e.name] = (val / maxVal);
                          });
                          return entry;
                        })}
                      >
                        <PolarGrid stroke="rgba(255,255,255,0.08)" />
                        <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.5)' }} />
                        {result.experiments.map((exp, i) => (
                          <Radar
                            key={exp.id}
                            name={exp.name}
                            dataKey={exp.name}
                            stroke={PALETTE[i % PALETTE.length]}
                            fill={PALETTE[i % PALETTE.length]}
                            fillOpacity={0.15}
                          />
                        ))}
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Tooltip
                          contentStyle={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', fontSize: 12 }}
                          formatter={(v: any) => [typeof v === 'number' ? `${(v * 100).toFixed(1)}%` : v, 'Score']}
                        />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
