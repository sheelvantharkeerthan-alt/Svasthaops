import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, CheckCircle, XCircle, AlertTriangle,
  RefreshCw, TrendingUp, TrendingDown, Zap, Cpu,
  Server, Heart, Bell, ExternalLink, ArrowRight,
  Shield, BarChart2, Clock,
} from 'lucide-react';
import {
  LineChart, Line, AreaChart, Area,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import Header from '../components/layout/Header';
import { monitoringAPI } from '../services/api';
import toast from 'react-hot-toast';

// ── Types ──────────────────────────────────────────────────────────────────
interface MonDeployment {
  id: string; name: string; model_name?: string; version_tag?: string;
  framework?: string; status: string; health_status?: string;
  endpoint_url?: string; port: number;
  total_requests: number; requests_1h: number; errors_1h: number;
  error_rate_1h: number; avg_latency_ms: number;
  last_health_check?: string; sparkline: number[];
  deployed_at?: string;
}
interface Alert { id: string; deployment_name?: string; type: string; severity: string; message: string; resolved: boolean; created_at?: string; }
interface Overview {
  deployments: { total: number; running: number; unhealthy: number; failed: number; stopped: number };
  requests_24h: number; errors_24h: number; error_rate_24h: number;
  avg_latency_ms: number; p95_latency_ms: number; total_requests: number; health_score: number;
}

// ── Constants ──────────────────────────────────────────────────────────────
const CHART_COLORS = {
  requests: '#6366f1', latency: '#f59e0b', errors: '#ef4444',
  success: '#10b981', cpu: '#8b5cf6', memory: '#06b6d4',
};

const WINDOW_OPTS = ['1h', '6h', '24h', '7d'] as const;
type Window = typeof WINDOW_OPTS[number];

// ── Tiny sparkline (pure SVG) ──────────────────────────────────────────────
function Spark({ data, color = '#6366f1' }: { data: number[]; color?: string }) {
  if (!data.length) return null;
  const max  = Math.max(...data, 1);
  const w = 80, h = 28;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - (v / max) * h;
    return `${x},${y}`;
  }).join(' ');
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={parseFloat(pts.split(' ').at(-1)!.split(',')[0])} cy={parseFloat(pts.split(' ').at(-1)!.split(',')[1])} r={2.5} fill={color} />
    </svg>
  );
}

// ── Health score ring ──────────────────────────────────────────────────────
function HealthRing({ score }: { score: number }) {
  const r = 36, circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score >= 80 ? '#10b981' : score >= 50 ? '#f59e0b' : '#ef4444';
  return (
    <div className="relative w-24 h-24">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 96 96">
        <circle cx={48} cy={48} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth={8} />
        <circle cx={48} cy={48} r={r} fill="none" stroke={color} strokeWidth={8}
          strokeDasharray={`${fill} ${circ}`} strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 1s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold" style={{ color }}>{score}</span>
        <span className="text-[9px] text-white/30">/ 100</span>
      </div>
    </div>
  );
}

// ── Alert pill ─────────────────────────────────────────────────────────────
function AlertPill({ alert, onResolve }: { alert: Alert; onResolve: () => void }) {
  const sev = alert.severity === 'critical'
    ? 'border-red-500/25 bg-red-500/[0.04] text-red-300'
    : 'border-amber-500/25 bg-amber-500/[0.04] text-amber-300';
  const Icon = alert.severity === 'critical' ? XCircle : AlertTriangle;
  return (
    <div className={`flex items-start gap-3 glass-card p-3.5 border ${sev}`}>
      <Icon size={14} className="flex-shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold">{alert.message}</p>
        <p className="text-[10px] text-white/30 mt-0.5">
          {alert.deployment_name} · {alert.created_at ? new Date(alert.created_at).toLocaleTimeString() : ''}
        </p>
      </div>
      {!alert.resolved && (
        <button onClick={onResolve} className="text-[10px] px-2 py-0.5 rounded-lg bg-white/[0.06] text-white/40 hover:text-white/70 hover:bg-white/[0.1] transition-colors flex-shrink-0">
          Resolve
        </button>
      )}
    </div>
  );
}

// ── Deployment row ─────────────────────────────────────────────────────────
function DepRow({ dep, onSelect }: { dep: MonDeployment; onSelect: () => void }) {
  const isHealthy = dep.health_status === 'healthy';
  const errorRate = (dep.error_rate_1h * 100).toFixed(1);
  const sparkColor = dep.error_rate_1h > 0.1 ? '#ef4444' : '#6366f1';

  return (
    <tr onClick={onSelect} className="border-b border-white/[0.04] hover:bg-white/[0.02] cursor-pointer transition-colors group">
      <td className="px-5 py-4">
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isHealthy ? 'bg-emerald-400' : dep.status === 'running' ? 'bg-amber-400 animate-pulse' : 'bg-slate-500'}`} />
          <div>
            <p className="text-sm font-medium text-white/80 group-hover:text-white transition-colors">{dep.name}</p>
            <p className="text-xs text-white/30">{dep.model_name} · v{dep.version_tag}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-4 text-center">
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium
          ${dep.status === 'running' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>
          {dep.status}
        </span>
      </td>
      <td className="px-4 py-4 text-sm font-mono text-white/60 text-right">{dep.requests_1h.toLocaleString()}</td>
      <td className="px-4 py-4 text-right">
        <span className={`text-xs font-mono ${parseFloat(errorRate) > 5 ? 'text-red-400' : 'text-white/50'}`}>{errorRate}%</span>
      </td>
      <td className="px-4 py-4 text-right">
        <span className={`text-xs font-mono ${dep.avg_latency_ms > 500 ? 'text-red-400' : dep.avg_latency_ms > 200 ? 'text-amber-400' : 'text-emerald-400'}`}>
          {dep.avg_latency_ms.toFixed(0)}ms
        </span>
      </td>
      <td className="px-4 py-4">
        <div className="flex justify-end">
          <Spark data={dep.sparkline} color={sparkColor} />
        </div>
      </td>
      <td className="px-4 py-4 text-right">
        <ArrowRight size={14} className="text-white/20 group-hover:text-white/50 transition-colors ml-auto" />
      </td>
    </tr>
  );
}

// ── Custom tooltip ─────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-card px-3 py-2.5 border border-white/10 text-xs shadow-2xl">
      <p className="text-white/40 mb-1.5">{label}</p>
      {payload.map((p: any) => (
        <div key={p.name} className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-white/50">{p.name}:</span>
          <span className="text-white/80 font-mono font-medium">{typeof p.value === 'number' ? p.value.toFixed(2) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────
export default function Monitoring() {
  const navigate = useNavigate();

  const [overview,  setOverview]  = useState<Overview | null>(null);
  const [deps,      setDeps]      = useState<MonDeployment[]>([]);
  const [alerts,    setAlerts]    = useState<Alert[]>([]);
  const [selDep,    setSelDep]    = useState<MonDeployment | null>(null);
  const [metrics,   setMetrics]   = useState<any>(null);
  const [healthHist, setHealthHist] = useState<any[]>([]);
  const [window,    setWindow]    = useState<Window>('1h');
  const [loading,   setLoading]   = useState(true);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const intervalRef = useRef<NodeJS.Timeout>();

  // ── Load ────────────────────────────────────────────────────────────────
  const loadAll = useCallback(async () => {
    try {
      const [ovRes, dRes, aRes] = await Promise.all([
        monitoringAPI.getOverview(),
        monitoringAPI.getDeployments(),
        monitoringAPI.getAlerts(false),
      ]);
      setOverview(ovRes.data);
      setDeps(dRes.data);
      setAlerts(aRes.data);
      if (!selDep && dRes.data.length > 0) setSelDep(dRes.data[0]);
    } catch { toast.error('Failed to load monitoring data'); }
    finally { setLoading(false); }
  }, []);

  const loadMetrics = useCallback(async () => {
    if (!selDep) return;
    setMetricsLoading(true);
    try {
      const [mRes, hRes] = await Promise.all([
        monitoringAPI.getMetrics(selDep.id, window),
        monitoringAPI.getHealthHistory(selDep.id, 24),
      ]);
      setMetrics(mRes.data);
      setHealthHist(hRes.data);
    } catch {} finally { setMetricsLoading(false); }
  }, [selDep, window]);

  useEffect(() => { loadAll(); }, []);
  useEffect(() => { if (selDep) loadMetrics(); }, [selDep, window]);

  // Auto-refresh
  useEffect(() => {
    if (!autoRefresh) { clearInterval(intervalRef.current); return; }
    intervalRef.current = setInterval(() => { loadAll(); if (selDep) loadMetrics(); }, 30000);
    return () => clearInterval(intervalRef.current);
  }, [autoRefresh, selDep, window]);

  const handleResolveAlert = async (id: string) => {
    await monitoringAPI.resolveAlert(id);
    setAlerts(a => a.filter(al => al.id !== id));
    toast.success('Alert resolved');
  };

  const handleHealthCheck = async (depId: string) => {
    try {
      const { data } = await monitoringAPI.runHealthCheck(depId);
      toast.success(`Health: ${data.status}`);
      loadAll();
    } catch { toast.error('Health check failed'); }
  };

  // Chart data formatting
  const fmt = (ts: string) => {
    const d = new Date(ts);
    if (window === '7d') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    if (window === '24h') return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  const chartData = (metrics?.buckets || []).map((b: any) => ({
    ...b, time: fmt(b.timestamp),
    traffic: b.requests, error_count: b.errors,
  }));

  const pieData = overview ? [
    { name: 'Running',  value: overview.deployments.running,  color: '#10b981' },
    { name: 'Stopped',  value: overview.deployments.stopped,  color: '#64748b' },
    { name: 'Unhealthy',value: overview.deployments.unhealthy,color: '#f59e0b' },
    { name: 'Failed',   value: overview.deployments.failed,   color: '#ef4444' },
  ].filter(d => d.value > 0) : [];

  if (loading) return (
    <div><Header title="Monitoring" />
      <div className="flex items-center justify-center h-96">
        <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
      </div>
    </div>
  );

  return (
    <div>
      <Header title="Monitoring" subtitle="Production model health and performance" />
      <div className="p-8 space-y-6 animate-fade-in">

        {/* ── Platform header ── */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <Shield size={18} className={`${(overview?.health_score || 0) >= 80 ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div>
              <h2 className="text-sm font-semibold text-white/70">Platform Health</h2>
              <p className="text-xs text-white/30">{deps.length} deployment{deps.length !== 1 ? 's' : ''} monitored</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {alerts.length > 0 && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs">
                <Bell size={12} /> {alerts.length} active alert{alerts.length !== 1 ? 's' : ''}
              </div>
            )}
            <button onClick={() => setAutoRefresh(r => !r)}
              className={`btn-ghost text-xs ${autoRefresh ? 'text-emerald-400 border-emerald-500/25' : ''}`}>
              <RefreshCw size={12} className={autoRefresh ? 'animate-spin' : ''} style={{ animationDuration: '3s' }} />
              {autoRefresh ? 'Live (30s)' : 'Paused'}
            </button>
            <button onClick={loadAll} className="btn-ghost text-xs"><RefreshCw size={12} /> Refresh</button>
          </div>
        </div>

        {/* ── Overview cards ── */}
        {overview && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Health Score', value: <HealthRing score={overview.health_score} />, wide: true },
              { label: 'Requests (24h)', value: overview.requests_24h.toLocaleString(), sub: 'total', color: 'text-indigo-400' },
              { label: 'Errors (24h)', value: overview.errors_24h, sub: `${(overview.error_rate_24h * 100).toFixed(1)}%`, color: overview.errors_24h > 0 ? 'text-red-400' : 'text-emerald-400' },
              { label: 'Avg Latency', value: `${overview.avg_latency_ms.toFixed(0)}ms`, sub: `p95: ${overview.p95_latency_ms.toFixed(0)}ms`, color: 'text-amber-400' },
              { label: 'Running', value: overview.deployments.running, sub: `of ${overview.deployments.total}`, color: 'text-emerald-400' },
              { label: 'Unhealthy', value: overview.deployments.unhealthy, color: overview.deployments.unhealthy > 0 ? 'text-red-400' : 'text-white/30' },
              { label: 'Total Requests', value: overview.total_requests.toLocaleString(), color: 'text-purple-400' },
            ].map((c, i) => (
              <div key={i} className={`glass-card p-4 flex flex-col ${c.wide ? 'items-center justify-center' : ''}`}>
                {c.wide ? c.value : (
                  <>
                    <p className={`text-2xl font-bold font-mono ${c.color || 'text-white/70'}`}>{c.value}</p>
                    {c.sub && <p className="text-[10px] text-white/25 mt-0.5">{c.sub}</p>}
                    <p className="text-[11px] text-white/30 mt-1">{c.label}</p>
                  </>
                )}
                {c.wide && <p className="text-[11px] text-white/30 mt-1">{c.label}</p>}
              </div>
            ))}
          </div>
        )}

        {/* ── Main content: charts + alerts ── */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">

          {/* Left: deployment table + charts */}
          <div className="xl:col-span-2 space-y-5">

            {/* Deployment selector + window */}
            {deps.length > 0 && (
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  {deps.map(d => (
                    <button key={d.id} onClick={() => setSelDep(d)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all border
                        ${selDep?.id === d.id ? 'bg-blue-500/15 text-blue-300 border-blue-500/25' : 'bg-white/[0.04] text-white/40 border-white/[0.06] hover:text-white/60'}`}>
                      <div className={`w-1.5 h-1.5 rounded-full ${d.health_status === 'healthy' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      {d.name}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  {WINDOW_OPTS.map(w => (
                    <button key={w} onClick={() => setWindow(w)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all
                        ${window === w ? 'bg-blue-500/15 text-blue-300' : 'text-white/30 hover:text-white/60'}`}>
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {metricsLoading ? (
              <div className="h-64 flex items-center justify-center">
                <div className="w-6 h-6 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
              </div>
            ) : metrics ? (
              <div className="space-y-5">

                {/* Summary metric chips */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: 'Requests', value: metrics.summary.total_requests, color: 'text-indigo-400', icon: BarChart2 },
                    { label: 'Avg Latency', value: `${metrics.summary.avg_latency_ms.toFixed(0)}ms`, color: 'text-amber-400', icon: Zap },
                    { label: 'Error Rate', value: `${metrics.summary.error_rate.toFixed(1)}%`, color: metrics.summary.error_rate > 5 ? 'text-red-400' : 'text-emerald-400', icon: AlertTriangle },
                    { label: 'Avg CPU', value: `${metrics.summary.avg_cpu_pct.toFixed(0)}%`, color: 'text-purple-400', icon: Cpu },
                  ].map(s => (
                    <div key={s.label} className="glass-card p-3.5 flex items-center gap-3">
                      <s.icon size={16} className={`${s.color} flex-shrink-0`} />
                      <div>
                        <p className={`text-lg font-bold font-mono ${s.color}`}>{s.value}</p>
                        <p className="text-[10px] text-white/25">{s.label}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Traffic + Latency charts */}
                <div className="glass-card p-5">
                  <p className="text-xs font-semibold text-white/35 uppercase tracking-wider mb-4">
                    Request Traffic — {window}
                  </p>
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                      <defs>
                        <linearGradient id="gradReq" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={CHART_COLORS.requests} stopOpacity={0.25} />
                          <stop offset="95%" stopColor={CHART_COLORS.requests} stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="gradErr" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={CHART_COLORS.errors} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={CHART_COLORS.errors} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="time" tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 10 }}
                        tickLine={false} axisLine={false} interval="preserveStartEnd" />
                      <YAxis tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 10 }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="requests" name="Requests" stroke={CHART_COLORS.requests}
                        fill="url(#gradReq)" strokeWidth={1.5} dot={false} />
                      <Area type="monotone" dataKey="error_count" name="Errors" stroke={CHART_COLORS.errors}
                        fill="url(#gradErr)" strokeWidth={1.5} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Latency chart */}
                <div className="glass-card p-5">
                  <p className="text-xs font-semibold text-white/35 uppercase tracking-wider mb-4">
                    Latency (ms) — Avg &amp; P95
                  </p>
                  <ResponsiveContainer width="100%" height={140}>
                    <LineChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="time" tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 10 }}
                        tickLine={false} axisLine={false} interval="preserveStartEnd" />
                      <YAxis tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 10 }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Line type="monotone" dataKey="avg_latency" name="Avg (ms)" stroke={CHART_COLORS.latency}
                        strokeWidth={1.5} dot={false} />
                      <Line type="monotone" dataKey="p95_latency" name="P95 (ms)" stroke="#f97316"
                        strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {/* CPU + Memory */}
                <div className="grid grid-cols-2 gap-5">
                  {[
                    { key: 'cpu_pct', name: 'CPU %', color: CHART_COLORS.cpu, label: 'CPU Usage' },
                    { key: 'memory_pct', name: 'Memory %', color: CHART_COLORS.memory, label: 'Memory Usage' },
                  ].map(c => (
                    <div key={c.key} className="glass-card p-4">
                      <p className="text-xs font-semibold text-white/35 uppercase tracking-wider mb-3">{c.label}</p>
                      <ResponsiveContainer width="100%" height={110}>
                        <AreaChart data={chartData} margin={{ top: 2, right: 2, bottom: 0, left: -20 }}>
                          <defs>
                            <linearGradient id={`grad_${c.key}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%"  stopColor={c.color} stopOpacity={0.2} />
                              <stop offset="95%" stopColor={c.color} stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="time" tick={false} axisLine={false} />
                          <YAxis domain={[0, 100]} tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 10 }} tickLine={false} axisLine={false} />
                          <Tooltip content={<ChartTooltip />} />
                          <Area type="monotone" dataKey={c.key} name={c.name} stroke={c.color}
                            fill={`url(#grad_${c.key})`} strokeWidth={1.5} dot={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ))}
                </div>

                {/* Health history timeline */}
                {healthHist.length > 0 && (
                  <div className="glass-card p-4">
                    <p className="text-xs font-semibold text-white/35 uppercase tracking-wider mb-3">Health Check History</p>
                    <div className="flex items-end gap-0.5 h-8">
                      {healthHist.slice(0, 48).reverse().map((h, i) => (
                        <div key={i} title={`${h.status} — ${h.timestamp ? new Date(h.timestamp).toLocaleTimeString() : ''}`}
                          className={`flex-1 rounded-sm transition-all ${h.status === 'healthy' ? 'bg-emerald-500' : 'bg-red-500'}`}
                          style={{ height: h.status === 'healthy' ? '100%' : '40%', opacity: 0.7 + (i / healthHist.length) * 0.3 }} />
                      ))}
                    </div>
                    <div className="flex justify-between mt-1">
                      <span className="text-[9px] text-white/15">{healthHist.length > 0 ? new Date(healthHist[healthHist.length - 1].timestamp || '').toLocaleTimeString() : ''}</span>
                      <span className="text-[9px] text-white/15">Now</span>
                    </div>
                    <div className="flex items-center gap-4 mt-2">
                      <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-sm bg-emerald-500" /><span className="text-[10px] text-white/30">Healthy</span></div>
                      <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-sm bg-red-500" /><span className="text-[10px] text-white/30">Unhealthy</span></div>
                      <span className="text-[10px] text-white/20 ml-auto">{healthHist.filter(h => h.status === 'healthy').length}/{healthHist.length} passed</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-white/25 text-sm">
                Select a deployment to view metrics
              </div>
            )}

            {/* Deployments table */}
            {deps.length > 0 && (
              <div className="glass-card overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.05] flex items-center justify-between">
                  <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Live Deployments</p>
                  <button onClick={() => navigate('/deployments')} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors">
                    View All <ExternalLink size={10} />
                  </button>
                </div>
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/[0.04]">
                      {['Deployment', 'Status', 'Reqs/1h', 'Error %', 'Avg Latency', 'Traffic', ''].map(h => (
                        <th key={h} className="px-4 py-2.5 text-[10px] font-semibold text-white/25 uppercase tracking-wider text-right first:text-left">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {deps.map(d => (
                      <DepRow key={d.id} dep={d} onSelect={() => navigate(`/deployments/${d.id}`)} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Alerts + Pie + Health actions */}
          <div className="space-y-5">

            {/* Deployment distribution */}
            {overview && pieData.length > 0 && (
              <div className="glass-card p-5">
                <p className="text-xs font-semibold text-white/35 uppercase tracking-wider mb-4">Deployment Status</p>
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie data={pieData} cx="50%" cy="50%" innerRadius={45} outerRadius={65}
                      dataKey="value" paddingAngle={3} strokeWidth={0}>
                      {pieData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} fillOpacity={0.85} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend iconType="circle" iconSize={8}
                      formatter={(v) => <span className="text-[11px] text-white/40">{v}</span>} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Active alerts */}
            <div className="glass-card p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Bell size={13} className="text-white/40" />
                  <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Active Alerts</p>
                  {alerts.length > 0 && (
                    <span className="text-[10px] bg-red-500/15 text-red-400 px-1.5 py-0.5 rounded-full">{alerts.length}</span>
                  )}
                </div>
              </div>
              {alerts.length === 0 ? (
                <div className="text-center py-8">
                  <CheckCircle size={22} className="text-emerald-400/30 mx-auto mb-2" />
                  <p className="text-xs text-white/25">No active alerts</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {alerts.map(a => (
                    <AlertPill key={a.id} alert={a} onResolve={() => handleResolveAlert(a.id)} />
                  ))}
                </div>
              )}
            </div>

            {/* Health check actions */}
            {deps.length > 0 && (
              <div className="glass-card p-5">
                <p className="text-xs font-semibold text-white/35 uppercase tracking-wider mb-3">Manual Health Checks</p>
                <div className="space-y-2">
                  {deps.map(d => (
                    <div key={d.id} className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-white/60">{d.name}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <div className={`w-1.5 h-1.5 rounded-full ${d.health_status === 'healthy' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
                          <span className="text-[10px] text-white/25">
                            {d.health_status || 'unknown'} ·{' '}
                            {d.last_health_check ? new Date(d.last_health_check).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'never'}
                          </span>
                        </div>
                      </div>
                      <button onClick={() => handleHealthCheck(d.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] text-white/40 hover:bg-white/[0.08] hover:text-white/60 text-xs transition-colors">
                        <Heart size={10} /> Check
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Empty state */}
            {deps.length === 0 && (
              <div className="glass-card p-8 text-center">
                <Activity size={28} className="text-white/10 mx-auto mb-3" />
                <p className="text-sm text-white/30">No running deployments</p>
                <p className="text-xs text-white/15 mt-1">Deploy a model to start monitoring</p>
                <button onClick={() => navigate('/deployments')} className="btn-gradient text-xs mt-4">
                  Go to Deployments
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
