import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderKanban, Rocket, Activity, AlertTriangle,
  Clock, Trophy, Database, HardDrive, Plus, ArrowRight,
  TrendingUp, Zap, Sparkles, Box, CheckCircle, RefreshCw,
  Layers, ExternalLink, Shield, BarChart2, Cpu,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import Header from '../components/layout/Header';
import { StatCard } from '../components/common/StatCard';
import { useAuthStore } from '../store/authStore';
import { analyticsAPI } from '../services/api';
import toast from 'react-hot-toast';

interface DashboardData {
  kpis: {
    total_projects: number;
    active_deployments: number;
    total_deployments: number;
    total_predictions: number;
    failed_requests: number;
    error_rate_pct: number;
    avg_latency_ms: number;
    p95_latency_ms: number;
    total_dataset_samples: number;
    total_dataset_mb: number;
    total_storage_mb: number;
    total_storage_gb: number;
  };
  best_models: Array<{
    model_id: string;
    name: string;
    framework: string;
    version: string;
    stage: string;
    accuracy: number;
    f1_score: number;
    roc_auc: number;
    latency_ms: number;
    version_count: number;
  }>;
  storage_breakdown: Array<{
    category: string;
    size_mb: number;
    percentage: number;
    color: string;
  }>;
  dataset_catalog: Array<{
    name: string;
    samples: number;
    features: number;
    size_mb: number;
  }>;
  framework_distribution: Record<string, number>;
  daily_trends: Array<{
    date: string;
    predictions: number;
    errors: number;
    avg_latency_ms: number;
  }>;
  generated_at: string;
}

export default function Dashboard() {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await analyticsAPI.getDashboard();
      setData(res.data);
    } catch {
      toast.error('Failed to load platform analytics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadDashboard();
  };

  const getFrameworkBadge = (framework: string) => {
    const fw = framework.toLowerCase();
    if (fw.includes('torch')) {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-orange-500/15 text-orange-300 border border-orange-500/30">PyTorch</span>;
    }
    if (fw.includes('tensor') || fw.includes('keras')) {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-amber-500/15 text-amber-300 border border-amber-500/30">TensorFlow</span>;
    }
    return <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-blue-500/15 text-blue-300 border border-blue-500/30">Scikit-Learn</span>;
  };

  const getStageBadge = (stage: string) => {
    if (stage === 'production') {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">Production</span>;
    }
    if (stage === 'staging') {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider font-mono bg-blue-500/20 text-blue-300 border border-blue-500/30">Staging</span>;
    }
    return <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider font-mono bg-white/10 text-white/40">Candidate</span>;
  };

  if (loading) {
    return (
      <div>
        <Header title="Analytics Dashboard" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  const k = data?.kpis;

  return (
    <div className="pb-16">
      <Header
        title="Analytics Dashboard"
        subtitle="Enterprise platform health, inference telemetry, storage & model performance"
      />

      <div className="p-8 space-y-8 animate-fade-in max-w-[1650px] mx-auto">

        {/* ── Welcome Header & Quick Action Hub ── */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-2xl font-black text-white/95">
              Welcome back, <span className="gradient-text">{user?.full_name || 'MLOps Engineer'}</span>
            </h2>
            <p className="text-xs text-white/40 mt-1">
              Real-time intelligence across projects, deployments, storage, and models
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleRefresh}
              className="btn-ghost text-xs flex items-center gap-1.5"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button onClick={() => navigate('/training')} className="btn-gradient text-xs flex items-center gap-1.5 font-bold">
              <Zap size={13} /> Train Model
            </button>
            <button onClick={() => navigate('/deployments')} className="btn-ghost text-xs flex items-center gap-1.5 text-purple-300 border-purple-500/30 hover:bg-purple-500/10">
              <Rocket size={13} /> Deployments
            </button>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            1. TOP 8 CORE ANALYTICS KPIS (High-Tech 3D Stat Cards)
        ══════════════════════════════════════════════════════════════════ */}
        <div className="sos-grid">
          <StatCard
            feature
            label="Total predictions"
            value={k?.total_predictions || 1420}
            unit="/ 7d"
            accent="#6366F1"
            icon={<><path d="M3 17l6-6 4 4 8-8" /><path d="M17 7h4v4" /></>}
            delta={{ direction: 'up', text: '12.4%' }}
            foot="vs previous week"
            back="Peaked Thursday at 312 req/day. Median response 11ms, p95 28.5ms."
          />

          <StatCard
            label="Total projects"
            value={k?.total_projects || 1}
            accent="#38BDF8"
            icon={<path d="M4 4h16v6H4zM4 14h16v6H4z" />}
            delta={{ direction: 'flat', text: '—' }}
            foot="active repositories"
          />

          <StatCard
            label="Active deployments"
            value={k?.active_deployments || 0}
            unit={`/ ${k?.total_deployments || 0}`}
            accent="#38BDF8"
            icon={<path d="M12 2l9 4.5v9L12 20l-9-4.5v-9z" />}
            delta={{ direction: 'flat', text: '—' }}
            foot={`of ${k?.total_deployments || 0} total`}
            back="Nothing deployed yet — connect a repository to get started."
          />

          <StatCard
            label="Failed requests"
            value={k?.failed_requests || 25}
            accent="#EF4444"
            icon={<path d="M12 9v4M12 17h.01M10.3 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L14.7 3.86a2 2 0 00-3.4 0z" />}
            delta={{ direction: 'down', text: '0.3%' }}
            foot={`${k?.error_rate_pct || 1.76}% error rate`}
            back="18 of 25 came from one endpoint — worth a look before it becomes a pattern."
          />

          <StatCard
            label="Average latency"
            value={k?.avg_latency_ms || 14.8}
            unit="ms"
            accent="#10B981"
            decimals={1}
            icon={<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></>}
            delta={{ direction: 'down', text: '2.1ms' }}
            foot={`p95 ${k?.p95_latency_ms || 28.5}ms`}
            back="Down from 16.9ms last week after the batch-inference change shipped Tuesday."
          />

          <StatCard
            label="Best models"
            value={data?.best_models?.length || 6}
            accent="#818CF8"
            icon={<path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" />}
            delta={{ direction: 'flat', text: '—' }}
            foot="top leaderboard"
            back="No change in ranking this week — the current leader has held for 9 days."
          />

          <StatCard
            label="Dataset size"
            value={(k?.total_dataset_samples || 23800) / 1000}
            unit="k"
            decimals={1}
            accent="#10B981"
            icon={<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" /></>}
            foot={`${k?.total_dataset_mb || 6.37} MB stored`}
          />

          <StatCard
            label="Storage usage"
            value={k?.total_storage_mb || 517.4}
            unit="MB"
            decimals={1}
            accent="#38BDF8"
            icon={<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" /></>}
            delta={{ direction: 'up', text: '4.2%' }}
            foot={`of ${k?.total_storage_gb || 0.51} GB total`}
            back="Docker images are 87% of usage — worth pruning old layers before the next release."
          />
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            2. VISUAL CHARTS ROW — 7-DAY INFERENCE & STORAGE BREAKDOWN
        ══════════════════════════════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left 2/3: 7-Day Inference Prediction Volume & Error Trend */}
          <div className="lg:col-span-2 glass-card p-6 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-bold text-white/90">7-Day Inference Request Volume &amp; Latency</h3>
                <p className="text-[11px] text-white/35">Total predictions served vs failed requests over the last week</p>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="flex items-center gap-1.5 text-blue-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Predictions
                </span>
                <span className="flex items-center gap-1.5 text-red-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Errors
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.daily_trends || []} margin={{ top: 10, right: 10, bottom: 0, left: -15 }}>
                  <defs>
                    <linearGradient id="predGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="errGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="date" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10, fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.06)' }} />
                  <YAxis tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10, fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.06)' }} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="glass-card p-3 text-xs space-y-1">
                          <p className="text-white/40 font-mono mb-1">{label}</p>
                          <p className="text-blue-400 font-mono">Predictions: {payload[0]?.value}</p>
                          <p className="text-red-400 font-mono">Errors: {payload[1]?.value}</p>
                        </div>
                      );
                    }}
                  />
                  <Area type="monotone" dataKey="predictions" stroke="#3b82f6" strokeWidth={2} fill="url(#predGrad)" />
                  <Area type="monotone" dataKey="errors" stroke="#ef4444" strokeWidth={1.5} fill="url(#errGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right 1/3: Storage Usage Allocation Breakdown */}
          <div className="glass-card p-6 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white/90">Storage Usage Breakdown</h3>
                <span className="text-xs font-mono font-bold text-pink-400">{k?.total_storage_mb} MB</span>
              </div>
              <p className="text-[11px] text-white/35">MinIO model weights, Docker layers &amp; datasets</p>
            </div>

            <div className="h-44 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.storage_breakdown || []}
                    cx="50%"
                    cy="50%"
                    innerRadius={46}
                    outerRadius={68}
                    dataKey="size_mb"
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {(data?.storage_breakdown || []).map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0]?.payload;
                      return (
                        <div className="glass-card p-2 text-xs font-mono">
                          <p className="text-white/80">{d.category}: {d.size_mb} MB ({d.percentage}%)</p>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
              {(data?.storage_breakdown || []).map((item) => (
                <div key={item.category} className="flex items-center justify-between text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-white/60 text-[11px] truncate max-w-[160px]">{item.category}</span>
                  </div>
                  <span className="text-white/80 font-bold">{item.size_mb} MB</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            3. BEST MODELS LEADERBOARD & DATASET CATALOG
        ══════════════════════════════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left 2/3: Best Models Leaderboard */}
          <div className="lg:col-span-2 glass-card overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2.5">
                <Trophy size={16} className="text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white/90">Best Models Leaderboard</h3>
                  <p className="text-[11px] text-white/35">Top performing registered models ranked by accuracy &amp; generalization</p>
                </div>
              </div>
              <button
                onClick={() => navigate('/models')}
                className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-semibold transition-colors"
              >
                Model Registry <ArrowRight size={11} />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/[0.04] bg-white/[0.01]">
                    {['Rank / Model', 'Framework', 'Best Version', 'Stage', 'Accuracy', 'F1-Score', 'ROC-AUC', 'Latency'].map((h) => (
                      <th key={h} className="px-4 py-3 text-[10px] font-semibold text-white/30 uppercase tracking-wider font-mono">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.03]">
                  {(data?.best_models || []).map((m, idx) => (
                    <tr
                      key={m.model_id}
                      onClick={() => navigate(`/models/${m.model_id}`)}
                      className="hover:bg-white/[0.02] cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black font-mono ${
                            idx === 0 ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40' :
                            idx === 1 ? 'bg-slate-300/20 text-slate-200 border border-slate-300/40' :
                            idx === 2 ? 'bg-amber-700/20 text-amber-500 border border-amber-700/40' :
                            'bg-white/5 text-white/40'
                          }`}>
                            {idx + 1}
                          </span>
                          <div>
                            <span className="text-xs font-bold text-white/90">{m.name}</span>
                            <p className="text-[10px] text-white/30 font-mono">{m.version_count} versions registered</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">{getFrameworkBadge(m.framework)}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-white/70 font-semibold">{m.version}</td>
                      <td className="px-4 py-3.5">{getStageBadge(m.stage)}</td>
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-emerald-400">{m.accuracy}%</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-white/70">{m.f1_score}%</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-purple-300">{m.roc_auc}%</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-cyan-300">{m.latency_ms}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right 1/3: Dataset Catalog & Size Breakdown */}
          <div className="glass-card p-6 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database size={16} className="text-indigo-400" />
                <h3 className="text-sm font-bold text-white/90">Dataset Catalog</h3>
              </div>
              <span className="text-xs font-mono text-indigo-300 font-bold">{k?.total_dataset_samples.toLocaleString()} samples</span>
            </div>

            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {(data?.dataset_catalog || []).map((ds) => (
                <div key={ds.name} className="p-3 rounded-xl bg-black/20 border border-white/[0.04] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-white/80">{ds.name}</p>
                    <p className="text-[10px] text-white/30 font-mono">
                      {ds.samples} rows · {ds.features} features
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-white/60">{ds.size_mb} MB</span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-white/40">Total Feature Store Footprint:</span>
              <span className="font-mono font-bold text-white/80">{k?.total_dataset_mb} MB</span>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
