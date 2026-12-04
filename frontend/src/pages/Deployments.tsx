import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Rocket, Plus, CheckCircle, XCircle, Clock, RefreshCw,
  AlertCircle, StopCircle, Search, Box, Cpu, Server,
  Activity, ArrowUpRight, Zap,
} from 'lucide-react';
import Header from '../components/layout/Header';
import EmptyState from '../components/common/EmptyState';
import { deploymentsAPI, projectsAPI, modelsAPI } from '../services/api';
import type { Deployment, MLModel, Project } from '../types';
import toast from 'react-hot-toast';
import DeployWizard from '../components/deployments/DeployWizard';

// ── Status config ──────────────────────────────────────────────────────────
const STATUS: Record<string, { label: string; icon: typeof Clock; dot: string; badge: string }> = {
  pending:   { label: 'Pending',    icon: Clock,       dot: 'bg-slate-400',  badge: 'bg-slate-500/10 text-slate-300' },
  packaging: { label: 'Packaging',  icon: RefreshCw,   dot: 'bg-blue-400 animate-pulse',   badge: 'bg-blue-500/10 text-blue-300' },
  building:  { label: 'Building',   icon: RefreshCw,   dot: 'bg-amber-400 animate-pulse',  badge: 'bg-amber-500/10 text-amber-300' },
  deploying: { label: 'Deploying',  icon: RefreshCw,   dot: 'bg-purple-400 animate-pulse', badge: 'bg-purple-500/10 text-purple-300' },
  running:   { label: 'Running',    icon: CheckCircle, dot: 'bg-emerald-400',badge: 'bg-emerald-500/10 text-emerald-300' },
  unhealthy: { label: 'Unhealthy',  icon: AlertCircle, dot: 'bg-red-400 animate-pulse',    badge: 'bg-red-500/10 text-red-300' },
  stopping:  { label: 'Stopping',   icon: StopCircle,  dot: 'bg-slate-400',  badge: 'bg-slate-500/10 text-slate-300' },
  stopped:   { label: 'Stopped',    icon: StopCircle,  dot: 'bg-slate-500',  badge: 'bg-slate-600/10 text-slate-400' },
  failed:    { label: 'Failed',     icon: XCircle,     dot: 'bg-red-500',    badge: 'bg-red-500/10 text-red-300' },
};
const ACTIVE = new Set(['pending', 'packaging', 'building', 'deploying', 'running']);

// ── Mini stats bar ─────────────────────────────────────────────────────────
function StatsBar({ deps }: { deps: Deployment[] }) {
  const running   = deps.filter(d => d.status === 'running').length;
  const building  = deps.filter(d => ['packaging','building','deploying'].includes(d.status)).length;
  const failed    = deps.filter(d => d.status === 'failed').length;
  const requests  = deps.reduce((s, d) => s + (d.request_count || 0), 0);
  const avgLatency = deps.filter(d => d.avg_latency_ms).reduce((s, d) => s + d.avg_latency_ms, 0)
    / Math.max(1, deps.filter(d => d.avg_latency_ms).length);

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
      {[
        { label: 'Total',         value: deps.length, color: 'text-white/70' },
        { label: 'Running',       value: running,     color: 'text-emerald-400' },
        { label: 'Building',      value: building,    color: 'text-blue-400' },
        { label: 'Failed',        value: failed,      color: 'text-red-400' },
        { label: 'Total Requests',value: requests.toLocaleString(), color: 'text-purple-400' },
      ].map(s => (
        <div key={s.label} className="glass-card p-3 text-center">
          <p className={`text-xl font-bold font-mono ${s.color}`}>{s.value}</p>
          <p className="text-[11px] text-white/30 mt-0.5">{s.label}</p>
        </div>
      ))}
    </div>
  );
}

// ── Deployment card ────────────────────────────────────────────────────────
function DeploymentCard({ dep, onClick }: { dep: Deployment; onClick: () => void }) {
  const s = STATUS[dep.status] || STATUS.pending;
  const Icon = s.icon;
  const isActive = ACTIVE.has(dep.status);
  const isRunning = dep.status === 'running';

  return (
    <div
      onClick={onClick}
      className="glass-card p-6 cursor-pointer group hover:-translate-y-1 hover:shadow-xl transition-all duration-300 animate-fade-in"
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className={`p-2.5 rounded-xl ${isRunning ? 'bg-emerald-500/10' : 'bg-white/[0.05]'}`}>
          <Rocket size={20} className={isRunning ? 'text-emerald-400' : 'text-white/40'} />
        </div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${s.badge}`}>
          <Icon size={11} className={isActive && dep.status !== 'running' ? 'animate-spin' : ''} />
          {s.label}
        </span>
      </div>

      {/* Name */}
      <h3 className="text-base font-semibold text-white/90 mb-0.5 group-hover:text-white transition-colors">
        {dep.name}
      </h3>
      <p className="text-xs text-white/40 mb-4 truncate">
        {dep.model_name || '—'} · v{dep.version_tag || '?'} · :{dep.port}
      </p>

      {/* Endpoint */}
      {dep.endpoint_url && (
        <div className="flex items-center gap-2 mb-4 p-2.5 rounded-xl bg-emerald-500/[0.05] border border-emerald-500/15">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="text-xs font-mono text-emerald-300 truncate">{dep.endpoint_url}/predict</span>
          <ArrowUpRight size={10} className="text-emerald-400 flex-shrink-0" />
        </div>
      )}

      {/* Stats row */}
      <div className="flex items-center gap-4 text-xs text-white/30">
        <span>{dep.request_count.toLocaleString()} requests</span>
        {dep.avg_latency_ms > 0 && <span>{dep.avg_latency_ms.toFixed(0)}ms avg</span>}
        <span className="ml-auto">{dep.framework}</span>
      </div>

      {/* Footer */}
      <div className="mt-4 pt-4 border-t border-white/[0.04] flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <div className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
          <span className="text-[11px] text-white/25">{dep.replicas} replica{dep.replicas !== 1 ? 's' : ''} · {dep.memory_mb}MB</span>
        </div>
        <span className="text-[11px] text-white/20">
          {dep.created_at ? new Date(dep.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
        </span>
      </div>
    </div>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────
export default function Deployments() {
  const navigate = useNavigate();
  const [deps, setDeps]       = useState<Deployment[]>([]);
  const [models, setModels]   = useState<MLModel[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [showDeploy, setShowDeploy] = useState(false);

  // Auto-refresh running/building deployments
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = useCallback(async () => {
    try {
      const [dRes, mRes, pRes] = await Promise.all([
        deploymentsAPI.getAll(),
        modelsAPI.getAll(),
        projectsAPI.getAll(),
      ]);
      setDeps(dRes.data);
      setModels(mRes.data);
      setProjects(pRes.data);
    } catch { toast.error('Failed to load deployments'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, []);

  // Auto-refresh when there are active deployments
  useEffect(() => {
    if (!autoRefresh) return;
    const hasActive = deps.some(d => ACTIVE.has(d.status) && d.status !== 'running');
    if (!hasActive) return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [deps, autoRefresh, load]);

  const visible = deps.filter(d => {
    if (filterStatus && d.status !== filterStatus) return false;
    if (search) {
      const q = search.toLowerCase();
      return d.name.toLowerCase().includes(q) || (d.model_name || '').toLowerCase().includes(q);
    }
    return true;
  });

  if (loading) return (
    <div><Header title="Deployments" />
      <div className="flex items-center justify-center h-96">
        <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
      </div>
    </div>
  );

  return (
    <div>
      <Header title="Deployments" subtitle="Turn trained models into live production APIs" />
      <div className="p-8 animate-fade-in">

        <StatsBar deps={deps} />

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search deployments…" className="glass-input pl-9 text-sm w-full" />
          </div>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="glass-select text-sm">
            <option value="">All Statuses</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <button
            onClick={() => { setAutoRefresh(r => !r); }}
            className={`btn-ghost text-xs ${autoRefresh ? 'text-blue-400 border-blue-500/25' : ''}`}
            title="Auto-refresh">
            <RefreshCw size={13} className={autoRefresh && deps.some(d => ACTIVE.has(d.status) && d.status !== 'running') ? 'animate-spin' : ''} />
            {autoRefresh ? 'Live' : 'Paused'}
          </button>
          <button onClick={() => setShowDeploy(true)} className="btn-gradient text-sm ml-auto">
            <Plus size={15} /> New Deployment
          </button>
        </div>

        {/* Grid */}
        {visible.length === 0 ? (
          <EmptyState
            icon={Rocket}
            title={deps.length === 0 ? 'No deployments yet' : 'No deployments match filters'}
            description={deps.length === 0
              ? 'Deploy a model version to generate a live prediction API with health monitoring'
              : 'Try adjusting your search or status filter'}
            action={deps.length === 0
              ? <button onClick={() => setShowDeploy(true)} className="btn-gradient text-sm"><Plus size={15} /> New Deployment</button>
              : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visible.map(d => (
              <DeploymentCard key={d.id} dep={d} onClick={() => navigate(`/deployments/${d.id}`)} />
            ))}
          </div>
        )}
      </div>

      {/* Deploy Wizard */}
      {showDeploy && (
        <DeployWizard
          models={models}
          projects={projects}
          onClose={() => setShowDeploy(false)}
          onSuccess={id => { setShowDeploy(false); navigate(`/deployments/${id}`); }}
        />
      )}
    </div>
  );
}
