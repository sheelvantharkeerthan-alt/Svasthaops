import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, Filter, Download, GitCompareArrows, FlaskConical,
  CheckCircle, XCircle, Clock, RefreshCw, AlertCircle,
  ChevronUp, ChevronDown, ChevronsUpDown, ArrowUpDown,
} from 'lucide-react';
import Header from '../components/layout/Header';
import { experimentsAPI, projectsAPI } from '../services/api';
import type { Experiment, Project } from '../types';
import toast from 'react-hot-toast';

// ── Helpers ────────────────────────────────────────────────────────────────
const STATUS_STYLES: Record<string, { dot: string; badge: string; icon: typeof Clock }> = {
  created:   { dot: 'bg-slate-400',   badge: 'bg-slate-500/10 text-slate-300',   icon: Clock },
  queued:    { dot: 'bg-slate-400',   badge: 'bg-slate-500/10 text-slate-300',   icon: Clock },
  running:   { dot: 'bg-blue-400 animate-pulse', badge: 'bg-blue-500/10 text-blue-300',  icon: RefreshCw },
  completed: { dot: 'bg-emerald-400', badge: 'bg-emerald-500/10 text-emerald-300', icon: CheckCircle },
  failed:    { dot: 'bg-red-400',     badge: 'bg-red-500/10 text-red-300',       icon: XCircle },
  cancelled: { dot: 'bg-amber-400',   badge: 'bg-amber-500/10 text-amber-300',   icon: AlertCircle },
};

// Key classification metrics shown in table
const CLASS_METRICS = ['accuracy', 'f1_score', 'roc_auc', 'precision', 'recall'];
const REG_METRICS   = ['r2_score', 'rmse', 'mae', 'mse', 'explained_variance'];
// Which metrics to show depends on what's in the experiment
const pickMetricCols = (exps: Experiment[]) => {
  const allKeys = new Set(exps.flatMap(e => Object.keys(e.metrics || {})));
  const cls = CLASS_METRICS.filter(k => allKeys.has(k));
  const reg = REG_METRICS.filter(k => allKeys.has(k));
  return cls.length >= reg.length ? cls : reg;
};

type SortKey = 'name' | 'status' | 'created_at' | 'duration' | string;
type SortDir = 1 | -1;

const MetricBar = ({ value, max }: { value: number; max: number }) => (
  <div className="flex items-center gap-2">
    <span className="w-14 text-right font-mono text-xs text-white/70">{value.toFixed(4)}</span>
    <div className="flex-1 h-1.5 bg-white/[0.05] rounded-full overflow-hidden min-w-[40px]">
      <div
        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500"
        style={{ width: `${(value / (max || 1)) * 100}%` }}
      />
    </div>
  </div>
);

// ── Main Page ──────────────────────────────────────────────────────────────
export default function ExperimentHistory() {
  const navigate = useNavigate();
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterTag, setFilterTag] = useState('');

  // Sort
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>(-1);

  // Selection for comparison
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Derived metric columns
  const [metricCols, setMetricCols] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const [expRes, projRes] = await Promise.all([
        experimentsAPI.getAll(filterProject || undefined),
        projectsAPI.getAll(),
      ]);
      const exps = expRes.data;
      setExperiments(exps);
      setMetricCols(pickMetricCols(exps));
      setProjects(projRes.data);
    } catch {
      toast.error('Failed to load experiments');
    } finally {
      setLoading(false);
    }
  }, [filterProject]);

  useEffect(() => { load(); }, [filterProject]);

  // All unique tags from experiments
  const allTags = Array.from(new Set(experiments.flatMap(e => e.tags || [])));

  // Filtered + sorted list
  const visible = experiments
    .filter(e => {
      if (filterStatus && e.status !== filterStatus) return false;
      if (filterTag && !(e.tags || []).includes(filterTag)) return false;
      if (search) {
        const q = search.toLowerCase();
        const inName = e.name.toLowerCase().includes(q);
        const inTags = (e.tags || []).some(t => t.toLowerCase().includes(q));
        if (!inName && !inTags) return false;
      }
      return true;
    })
    .sort((a, b) => {
      let aVal: any, bVal: any;
      if (metricCols.includes(sortKey)) {
        aVal = a.metrics?.[sortKey] ?? -Infinity;
        bVal = b.metrics?.[sortKey] ?? -Infinity;
      } else if (sortKey === 'duration') {
        aVal = a.duration ?? 0;
        bVal = b.duration ?? 0;
      } else if (sortKey === 'created_at') {
        aVal = a.created_at ? new Date(a.created_at).getTime() : 0;
        bVal = b.created_at ? new Date(b.created_at).getTime() : 0;
      } else {
        aVal = (a as any)[sortKey] ?? '';
        bVal = (b as any)[sortKey] ?? '';
      }
      if (aVal < bVal) return sortDir;
      if (aVal > bVal) return -sortDir;
      return 0;
    });

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => (d === 1 ? -1 : 1));
    else { setSortKey(key); setSortDir(-1); }
  };

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleCompare = () => {
    const ids = Array.from(selected);
    if (ids.length < 2) return toast.error('Select at least 2 experiments');
    navigate(`/compare?ids=${ids.join(',')}`);
  };

  const handleExport = async (id: string, fmt: 'json' | 'csv') => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/v1/experiments/${id}/export?fmt=${fmt}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `experiment_${id}.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported as ${fmt.toUpperCase()}`);
    } catch {
      toast.error('Export failed');
    }
  };

  const SortIcon = ({ col }: { col: string }) => {
    if (sortKey !== col) return <ChevronsUpDown size={11} className="text-white/20" />;
    return sortDir === -1 ? <ChevronDown size={11} className="text-blue-400" /> : <ChevronUp size={11} className="text-blue-400" />;
  };

  // Per-metric max for bar scaling
  const metricMaxes = Object.fromEntries(
    metricCols.map(k => [k, Math.max(...visible.map(e => e.metrics?.[k] ?? 0), 0.001)])
  );

  if (loading) {
    return (
      <div><Header title="Experiment History" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Experiment History" subtitle="Full training history — every run, every metric" />
      <div className="p-8 animate-fade-in space-y-5">

        {/* Stats bar */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: 'Total', value: experiments.length, color: 'text-white/70' },
            { label: 'Completed', value: experiments.filter(e => e.status === 'completed').length, color: 'text-emerald-400' },
            { label: 'Running', value: experiments.filter(e => e.status === 'running').length, color: 'text-blue-400' },
            { label: 'Failed', value: experiments.filter(e => e.status === 'failed').length, color: 'text-red-400' },
            { label: 'Avg Duration',
              value: (() => { const d = experiments.filter(e => e.duration).map(e => e.duration!); return d.length ? `${(d.reduce((a,b)=>a+b,0)/d.length).toFixed(0)}s` : '—'; })(),
              color: 'text-purple-400' },
          ].map(s => (
            <div key={s.label} className="glass-card p-3 text-center">
              <p className={`text-xl font-bold font-mono ${s.color}`}>{s.value}</p>
              <p className="text-[11px] text-white/30 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name or tag…"
              className="glass-input pl-9 text-sm w-full" />
          </div>

          <select value={filterProject} onChange={e => setFilterProject(e.target.value)}
            className="glass-select text-sm">
            <option value="">All Projects</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>

          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
            className="glass-select text-sm">
            <option value="">All Statuses</option>
            {Object.keys(STATUS_STYLES).map(s => <option key={s} value={s}>{s}</option>)}
          </select>

          <select value={filterTag} onChange={e => setFilterTag(e.target.value)}
            className="glass-select text-sm">
            <option value="">All Tags</option>
            {allTags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>

          <div className="flex gap-2 ml-auto">
            {selected.size >= 2 && (
              <button onClick={handleCompare} className="btn-gradient text-xs px-3 py-2">
                <GitCompareArrows size={13} /> Compare ({selected.size})
              </button>
            )}
            {selected.size === 0 && (
              <span className="text-xs text-white/25 self-center">
                {visible.length} of {experiments.length} experiments
              </span>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  <th className="w-9 px-4 py-3">
                    <input type="checkbox"
                      checked={selected.size === visible.length && visible.length > 0}
                      onChange={e => setSelected(e.target.checked ? new Set(visible.map(x => x.id)) : new Set())}
                      className="w-3.5 h-3.5 rounded accent-blue-500" />
                  </th>
                  {[
                    { key: 'name', label: 'Experiment' },
                    { key: 'status', label: 'Status' },
                    ...metricCols.map(k => ({ key: k, label: k.replace(/_/g, ' ').toUpperCase() })),
                    { key: 'duration', label: 'Time' },
                    { key: 'created_at', label: 'Date' },
                  ].map(col => (
                    <th key={col.key}
                      onClick={() => handleSort(col.key)}
                      className="px-4 py-3 text-left text-[11px] font-semibold text-white/30 uppercase tracking-wider cursor-pointer hover:text-white/50 transition-colors whitespace-nowrap">
                      <span className="flex items-center gap-1.5">
                        {col.label} <SortIcon col={col.key} />
                      </span>
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right text-[11px] font-semibold text-white/30 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={6 + metricCols.length} className="text-center py-16 text-white/25 text-sm">
                      No experiments match your filters.
                    </td>
                  </tr>
                ) : visible.map(exp => {
                  const s = STATUS_STYLES[exp.status] || STATUS_STYLES.created;
                  const Icon = s.icon;
                  const isSelected = selected.has(exp.id);
                  return (
                    <tr key={exp.id}
                      className={`border-b border-white/[0.04] transition-all hover:bg-white/[0.03] ${isSelected ? 'bg-blue-500/[0.04]' : ''}`}>
                      <td className="px-4 py-3.5">
                        <input type="checkbox" checked={isSelected}
                          onChange={() => toggleSelect(exp.id)}
                          className="w-3.5 h-3.5 rounded accent-blue-500" />
                      </td>

                      {/* Name + tags */}
                      <td className="px-4 py-3.5 max-w-[220px]">
                        <button onClick={() => navigate(`/experiments/${exp.id}`)}
                          className="text-sm font-medium text-white/80 hover:text-white transition-colors text-left truncate block max-w-full">
                          {exp.name}
                        </button>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {(exp.tags || []).slice(0, 3).map(t => (
                            <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.05] text-white/35">{t}</span>
                          ))}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium ${s.badge}`}>
                          <Icon size={11} className={exp.status === 'running' ? 'animate-spin' : ''} />
                          {exp.status}
                        </span>
                      </td>

                      {/* Metric columns */}
                      {metricCols.map(k => (
                        <td key={k} className="px-4 py-3.5 min-w-[120px]">
                          {exp.metrics?.[k] != null
                            ? <MetricBar value={exp.metrics[k]} max={metricMaxes[k]} />
                            : <span className="text-white/20 text-xs">—</span>
                          }
                        </td>
                      ))}

                      {/* Duration */}
                      <td className="px-4 py-3.5 text-xs text-white/40 font-mono whitespace-nowrap">
                        {exp.duration ? `${exp.duration.toFixed(0)}s` : '—'}
                      </td>

                      {/* Date */}
                      <td className="px-4 py-3.5 text-xs text-white/35 whitespace-nowrap">
                        {exp.created_at ? new Date(exp.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1 justify-end">
                          <button onClick={() => navigate(`/experiments/${exp.id}`)}
                            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-white/40 hover:text-white/70 transition-all" title="View">
                            <FlaskConical size={13} />
                          </button>
                          <button onClick={() => handleExport(exp.id, 'json')}
                            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-white/40 hover:text-white/70 transition-all" title="Export JSON">
                            <Download size={13} />
                          </button>
                          <button
                            onClick={() => { toggleSelect(exp.id); }}
                            className={`p-1.5 rounded-lg transition-all text-xs font-medium
                              ${isSelected ? 'bg-blue-500/20 text-blue-300' : 'hover:bg-white/[0.06] text-white/30 hover:text-white/60'}`}
                            title="Compare">
                            <GitCompareArrows size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Legend for metric bars */}
        {metricCols.length > 0 && (
          <p className="text-[11px] text-white/20 text-right">
            Bar width = relative value within column · Hover row to highlight
          </p>
        )}
      </div>
    </div>
  );
}
