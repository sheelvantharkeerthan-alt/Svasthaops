import { useEffect, useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  FlaskConical,
  Trash2,
  Search,
  ArrowUpDown,
  ExternalLink,
  Cpu,
  GitBranch,
  Layers,
  Copy,
  Check,
  RefreshCw,
  SlidersHorizontal,
  ChevronRight,
  Terminal,
  Activity
} from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import EmptyState from '../components/common/EmptyState';
import StatusBadge from '../components/common/StatusBadge';
import { SdkQuickstartModal } from '../components/SdkQuickstartModal';
import { experimentsAPI, projectsAPI } from '../services/api';
import type { Project } from '../types';
import toast from 'react-hot-toast';

interface ExperimentRun {
  id: string;
  run_id?: string;
  project_id: string;
  name: string;
  description?: string;
  status: 'created' | 'running' | 'completed' | 'failed' | 'cancelled';
  entry_point?: string;
  hyperparameters?: Record<string, any>;
  code_version?: string;
  environment_snapshot?: {
    compute_tier?: string;
    python_version?: string;
    packages?: any[];
  };
  duration_seconds?: number;
  duration?: number;
  metrics_summary?: Record<string, any>;
  metrics?: Record<string, any>;
  artifacts?: any[];
  source?: string;
  tags?: string[];
  created_at?: string;
  start_time?: string;
  end_time?: string;
}

export default function Experiments() {
  const [runs, setRuns] = useState<ExperimentRun[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  
  // Filters & Sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('created_at_desc');
  
  // Selection for comparison hand-off
  const [selectedRunIds, setSelectedRunIds] = useState<Set<string>>(new Set());
  
  // Creation modal
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createProjectId, setCreateProjectId] = useState('');
  const [createEntryPoint, setCreateEntryPoint] = useState('train.py');
  const [createComputeTier, setCreateComputeTier] = useState('cpu_small');
  const [creating, setCreating] = useState(false);

  // Copied ID state
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSdkModal, setShowSdkModal] = useState(false);

  // Phase 6 — Tag filter & group-by
  const [projectTags, setProjectTags] = useState<{ tag: string; count: number }[]>([]);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [groupByTag, setGroupByTag] = useState(false);

  const navigate = useNavigate();
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);


  // Initial load
  useEffect(() => {
    loadProjectsAndRuns();
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  // Reload when project selection changes
  useEffect(() => {
    fetchRuns();
    fetchProjectTags();
  }, [selectedProjectId, statusFilter, sortBy, selectedTag]);


  // Set up live reactivity polling when any run is running
  useEffect(() => {
    const hasRunningRuns = runs.some(r => r.status === 'running' || r.status === 'created');
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    if (hasRunningRuns) {
      pollTimerRef.current = setInterval(() => {
        fetchRuns(true); // silent refresh
      }, 3000);
    }

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [runs, selectedProjectId, statusFilter, sortBy]);

  const loadProjectsAndRuns = async () => {
    setLoading(true);
    try {
      const projRes = await projectsAPI.getAll();
      setProjects(projRes.data || []);
      if (projRes.data && projRes.data.length > 0 && !selectedProjectId) {
        // keep selectedProjectId as '' (all) or first project
      }
      await fetchRuns();
      await fetchProjectTags();
    } catch {
      toast.error('Failed to load experiments catalog');
    } finally {
      setLoading(false);
    }
  };

  const fetchProjectTags = async () => {
    try {
      const pId = selectedProjectId || 'all';
      const { data } = await experimentsAPI.getProjectTags(pId);
      setProjectTags(data?.tags || []);
    } catch {
      // tags are best-effort, ignore errors
    }
  };

  const fetchRuns = async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      // Build sort query
      let sort_by = 'created_at';
      let sort_order = 'desc';
      if (sortBy === 'created_at_asc') {
        sort_by = 'created_at';
        sort_order = 'asc';
      } else if (sortBy === 'duration_desc') {
        sort_by = 'duration_seconds';
        sort_order = 'desc';
      } else if (sortBy === 'duration_asc') {
        sort_by = 'duration_seconds';
        sort_order = 'asc';
      } else if (sortBy === 'name_asc') {
        sort_by = 'name';
        sort_order = 'asc';
      }

      const pId = selectedProjectId || 'all';
      const params: any = {
        sort_by,
        sort_order,
        limit: 100
      };
      if (statusFilter !== 'all') {
        params.status = statusFilter;
      }
      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }
      if (selectedTag) {
        params.tag = selectedTag;
      }

      // Query modern Phase 0/1 runs API
      const { data } = await experimentsAPI.getRuns(pId, params);
      setRuns(data || []);
    } catch {
      // Fallback to legacy getAll if needed
      try {
        const { data } = await experimentsAPI.getAll(selectedProjectId || undefined);
        const transformed: ExperimentRun[] = (data || []).map((e: any) => ({
          id: e.id,
          run_id: e.id,
          project_id: e.project_id,
          name: e.name,
          description: e.description,
          status: e.status || 'completed',
          duration_seconds: e.duration || 0,
          metrics_summary: e.metrics || {},
          created_at: e.created_at,
          source: 'legacy'
        }));
        setRuns(transformed);
      } catch {
        // silent ignore
      }
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };


  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchRuns();
  };

  const handleCreateRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !createProjectId) {
      toast.error('Run name and project are required');
      return;
    }
    setCreating(true);
    try {
      const payload = {
        name: createName.trim(),
        description: createDescription.trim(),
        entry_point: createEntryPoint,
        compute_tier: createComputeTier,
        source: 'catalog_manual'
      };
      const { data } = await experimentsAPI.create({
        name: createName.trim(),
        description: createDescription.trim(),
        project_id: createProjectId,
        params: {}
      });
      toast.success('Experiment run created!');
      setShowCreate(false);
      setCreateName('');
      setCreateDescription('');
      fetchRuns();
      if (data?.id) {
        navigate(`/experiments/${data.id}`);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to create run');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteRun = async (e: React.MouseEvent, run: ExperimentRun) => {
    e.stopPropagation();
    if (!confirm(`Delete experiment run "${run.name}" (${run.run_id || run.id})?`)) return;
    try {
      const pId = run.project_id || selectedProjectId || 'all';
      const rId = run.run_id || run.id;
      await experimentsAPI.deleteRun(pId, rId);
      toast.success('Run deleted');
      // Deselect if selected
      setSelectedRunIds(prev => {
        const next = new Set(prev);
        next.delete(rId);
        next.delete(run.id);
        return next;
      });
      fetchRuns();
    } catch {
      toast.error('Failed to delete experiment run');
    }
  };

  const toggleSelectRun = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedRunIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedRunIds.size === runs.length && runs.length > 0) {
      setSelectedRunIds(new Set());
    } else {
      setSelectedRunIds(new Set(runs.map(r => r.run_id || r.id)));
    }
  };

  const handleCopyId = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success('Copied run ID to clipboard');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCompareSelected = () => {
    const ids = Array.from(selectedRunIds).join(',');
    navigate(`/experiments/compare?ids=${encodeURIComponent(ids)}`);
  };

  const formatDuration = (secs?: number) => {
    if (secs === undefined || secs === null) return '—';
    if (secs < 60) return `${secs.toFixed(1)}s`;
    if (secs < 3600) return `${Math.floor(secs / 60)}m ${Math.floor(secs % 60)}s`;
    return `${(secs / 3600).toFixed(1)}h`;
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateStr;
    }
  };

  // Status count stats
  const statusCounts = useMemo(() => {
    const counts = { all: runs.length, running: 0, completed: 0, failed: 0, cancelled: 0 };
    runs.forEach(r => {
      if (r.status === 'running' || r.status === 'created') counts.running++;
      else if (r.status === 'completed') counts.completed++;
      else if (r.status === 'failed') counts.failed++;
      else if (r.status === 'cancelled') counts.cancelled++;
    });
    return counts;
  }, [runs]);

  // Phase 6 — grouped runs for Group-by-Tag view
  const groupedRuns = useMemo(() => {
    if (!groupByTag) return null;
    const groups: Record<string, ExperimentRun[]> = {};
    const untagged: ExperimentRun[] = [];
    runs.forEach(r => {
      const tags = r.tags || [];
      if (tags.length === 0) {
        untagged.push(r);
      } else {
        tags.forEach(tag => {
          if (!groups[tag]) groups[tag] = [];
          groups[tag].push(r);
        });
      }
    });
    const result: { tag: string; runs: ExperimentRun[] }[] = Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tag, runs]) => ({ tag, runs }));
    if (untagged.length > 0) result.push({ tag: '__untagged__', runs: untagged });
    return result;
  }, [runs, groupByTag]);

  return (
    <div>
      <Header
        title="Experiments Catalog"
        subtitle="Track, monitor live metrics, filter runs, and hand-off to comparison"
      />

      <div className="p-8 max-w-7xl mx-auto animate-fade-in space-y-6">
        {/* Top Control Bar: Project Selector, Search, Sort & Actions */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Project Picker */}
            <div className="relative">
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="glass-select text-sm py-2 px-3 pr-8 min-w-[200px] font-medium"
              >
                <option value="">🌐 All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    📁 {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Search Input */}
            <form onSubmit={handleManualSearch} className="relative flex-1 min-w-[240px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search run name, ID, tag, commit..."
                className="glass-input pl-9 pr-3 py-2 text-sm w-full"
              />
            </form>

            <button
              onClick={() => fetchRuns()}
              title="Refresh Catalog"
              className={`p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-white/60 hover:text-white transition-all ${
                isRefreshing ? 'animate-spin text-blue-400' : ''
              }`}
            >
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* Sort Dropdown */}
            <div className="flex items-center gap-2 text-xs text-white/40 bg-white/[0.02] border border-white/10 rounded-xl px-3 py-1.5">
              <ArrowUpDown size={13} />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent text-white/80 text-xs focus:outline-none cursor-pointer"
              >
                <option value="created_at_desc">Newest First</option>
                <option value="created_at_asc">Oldest First</option>
                <option value="duration_desc">Duration (Longest)</option>
                <option value="duration_asc">Duration (Shortest)</option>
                <option value="name_asc">Name (A-Z)</option>
              </select>
            </div>

            <button
              onClick={() => setShowSdkModal(true)}
              className="btn-ghost text-xs flex items-center gap-1.5 py-2 px-3 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/10 rounded-xl transition"
            >
              <Terminal size={14} /> SDK Quickstart
            </button>

            <button
              onClick={() => setShowCreate(true)}
              className="btn-gradient text-sm flex items-center gap-2 py-2 px-4 shadow-lg shadow-blue-500/10"
            >
              <Plus size={16} /> New Run
            </button>
          </div>
        </div>

        {/* Status Filter Tabs / Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-white/[0.06]">
          {[
            { id: 'all', label: 'All Runs', count: statusCounts.all },
            { id: 'running', label: 'Active / Running', count: statusCounts.running, isLive: true },
            { id: 'completed', label: 'Completed', count: statusCounts.completed },
            { id: 'failed', label: 'Failed', count: statusCounts.failed },
            { id: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled }
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  active
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 shadow-sm'
                    : 'text-white/50 hover:text-white/80 hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                {tab.isLive && tab.count > 0 && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                )}
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    active ? 'bg-blue-400/20 text-blue-200' : 'bg-white/[0.06] text-white/40'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Phase 6 — Tag Cloud Filter Bar */}
        {projectTags.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-[10px] text-white/30 font-mono shrink-0 uppercase tracking-widest">Tags</span>
            {selectedTag && (
              <button
                onClick={() => setSelectedTag('')}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-500/20 text-blue-300 border border-blue-500/40 hover:bg-blue-500/30 transition-all shrink-0"
              >
                ✕ clear
              </button>
            )}
            {projectTags.map(({ tag, count }) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  onClick={() => setSelectedTag(active ? '' : tag)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all shrink-0 ${
                    active
                      ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                      : 'bg-white/[0.05] text-white/50 border border-white/10 hover:border-white/20 hover:text-white/80'
                  }`}
                >
                  <span># {tag}</span>
                  <span className="text-[10px] opacity-60 font-mono">{count}</span>
                </button>
              );
            })}
            {/* Group-by Toggle */}
            <div className="ml-auto shrink-0">
              <button
                onClick={() => setGroupByTag(g => !g)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                  groupByTag
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'text-white/40 border-white/10 hover:text-white/70 hover:border-white/20'
                }`}
              >
                <Layers size={12} />
                Group by tag
              </button>
            </div>
          </div>
        )}

        {/* Table & Runs Content */}
        {loading ? (
          <div className="glass-card p-12 flex flex-col items-center justify-center min-h-[320px] gap-3">
            <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
            <p className="text-sm text-white/40 font-mono">Loading experiment runs...</p>
          </div>
        ) : runs.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title={searchQuery ? 'No matching runs found' : 'No experiment runs found'}
            description={
              searchQuery
                ? 'Try adjusting your search query or status filter.'
                : 'Runs created via "Run as Job" in the Workspace or logged via SDK will appear here automatically.'
            }
            action={
              <div className="flex gap-3 mt-2">
                {selectedProjectId && (
                  <button
                    onClick={() => navigate(`/workspace?project=${selectedProjectId}`)}
                    className="btn-ghost text-xs flex items-center gap-1.5"
                  >
                    <Terminal size={14} /> Open Workspace
                  </button>
                )}
                <button onClick={() => setShowCreate(true)} className="btn-gradient text-xs flex items-center gap-1.5">
                  <Plus size={14} /> Create Run
                </button>
              </div>
            }
          />
        ) : (() => {
          // Helper: render a runs table for a given list of runs
          const renderRunsTable = (runsToRender: ExperimentRun[]) => (
            <div className="overflow-x-auto">
              <table className="glass-table w-full">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.02]">
                    <th className="w-10 px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedRunIds.size === runs.length && runs.length > 0}
                        onChange={toggleSelectAll}
                        className="rounded border-white/20 bg-white/5 text-blue-500 focus:ring-0 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Status</th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Run Name &amp; ID</th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Source / Tier</th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Version</th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Primary Metrics</th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Duration</th>
                    <th className="py-3 px-4 font-semibold text-xs text-white/60">Created</th>
                    <th className="w-16 py-3 px-4 text-right font-semibold text-xs text-white/60">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {runsToRender.map((run) => {
                    const rId = run.run_id || run.id;
                    const isSelected = selectedRunIds.has(rId) || selectedRunIds.has(run.id);
                    const isRunning = run.status === 'running' || run.status === 'created';
                    const metrics = run.metrics_summary || run.metrics || {};
                    const metricEntries = Object.entries(metrics).slice(0, 3);
                    const computeTier = run.environment_snapshot?.compute_tier || 'cpu_small';

                    return (
                      <tr
                        key={rId}
                        onClick={() => navigate(`/experiments/${rId}`)}
                        className={`group cursor-pointer transition-all hover:bg-blue-500/[0.03] ${
                          isSelected ? 'bg-blue-500/[0.06]' : ''
                        }`}
                      >
                        {/* Checkbox */}
                        <td
                          className="px-4 py-3.5 text-center"
                          onClick={(e) => toggleSelectRun(rId, e)}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="rounded border-white/20 bg-white/5 text-blue-500 focus:ring-0 cursor-pointer"
                          />
                        </td>

                        {/* Status Badge */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={run.status} />
                            {isRunning && (
                              <span className="flex h-2 w-2 relative">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Run Name & ID */}
                        <td className="px-4 py-3.5">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white/90 group-hover:text-blue-400 transition-colors">
                                {run.name}
                              </span>
                              {run.entry_point && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-white/40">
                                  {run.entry_point}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[11px] font-mono text-white/35">
                                {rId}
                              </span>
                              <button
                                onClick={(e) => handleCopyId(e, rId)}
                                title="Copy Run ID"
                                className="p-0.5 text-white/20 hover:text-white/60 transition-colors"
                              >
                                {copiedId === rId ? (
                                  <Check size={11} className="text-emerald-400" />
                                ) : (
                                  <Copy size={11} />
                                )}
                              </button>
                            </div>
                            {run.description && (
                              <p className="text-xs text-white/30 truncate max-w-xs mt-0.5">
                                {run.description}
                              </p>
                            )}
                            {/* Phase 6 - tag chips in row */}
                            {(run.tags || []).length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {(run.tags || []).map(tag => (
                                  <span key={tag} className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300">
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Source / Tier */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex flex-col gap-1">
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-white/60 bg-white/[0.03] border border-white/10 px-2 py-0.5 rounded-md w-fit">
                              <Layers size={11} className="text-blue-400" />
                              {run.source || 'workspace_job'}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-white/40">
                              <Cpu size={10} />
                              {computeTier}
                            </span>
                          </div>
                        </td>

                        {/* Code Version */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {run.code_version ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-white/50 bg-white/[0.02] border border-white/5 px-2 py-0.5 rounded">
                              <GitBranch size={11} className="text-purple-400" />
                              {run.code_version.startsWith('chk_')
                                ? run.code_version.slice(0, 12)
                                : run.code_version.slice(0, 8)}
                            </span>
                          ) : (
                            <span className="text-xs text-white/20 font-mono">--</span>
                          )}
                        </td>

                        {/* Primary Metrics */}
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5 max-w-xs">
                            {metricEntries.length > 0 ? (
                              metricEntries.map(([k, v]) => {
                                const valNum = typeof v === 'number' ? v : typeof (v as any)?.last === 'number' ? (v as any).last : null;
                                return (
                                  <span
                                    key={k}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-white/[0.04] border border-white/5 text-white/70 font-mono"
                                  >
                                    <Activity size={10} className="text-blue-400" />
                                    <span className="text-white/40">{k}:</span>
                                    <span className="font-semibold text-white/90">
                                      {valNum !== null ? valNum.toFixed(4) : String(v)}
                                    </span>
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-xs text-white/20 font-mono">--</span>
                            )}
                          </div>
                        </td>

                        {/* Duration */}
                        <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-white/60">
                          {formatDuration(run.duration_seconds ?? run.duration)}
                        </td>

                        {/* Created Date */}
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs text-white/40">
                          {formatDate(run.created_at || run.start_time)}
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3.5 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => navigate(`/experiments/${rId}`)}
                              title="View Details"
                              className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-white transition-all"
                            >
                              <ChevronRight size={15} />
                            </button>
                            <button
                              onClick={(e) => handleDeleteRun(e, run)}
                              title="Delete Run"
                              className="p-1.5 rounded-lg hover:bg-red-500/10 text-white/30 hover:text-red-400 transition-all"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );

          if (groupByTag && groupedRuns) {
            return (
              <div className="space-y-4">
                {groupedRuns.map(({ tag, runs: groupRuns }) => (
                  <div key={tag} className="glass-card p-0 overflow-hidden border border-white/10 shadow-xl">
                    <div className="flex items-center gap-2 px-4 py-2.5 bg-white/[0.03] border-b border-white/[0.06]">
                      <span className="text-[11px] font-mono text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-full">
                        {tag === '__untagged__' ? '(untagged)' : `# ${tag}`}
                      </span>
                      <span className="text-[10px] text-white/30">
                        {groupRuns.length} run{groupRuns.length !== 1 ? 's' : ''}
                      </span>
                    </div>
                    {renderRunsTable(groupRuns)}
                  </div>
                ))}
              </div>
            );
          }

          return (
            <div className="glass-card p-0 overflow-hidden border border-white/10 shadow-2xl">
              {renderRunsTable(runs)}
            </div>
          );
        })()}

        {/* Floating Multi-Select Comparison Action Drawer */}
        {selectedRunIds.size > 0 && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-gray-900/90 backdrop-blur-xl border border-blue-500/30 shadow-2xl rounded-2xl px-6 py-3.5 flex items-center gap-6 animate-slide-up">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-400 animate-pulse" />
              <span className="text-sm font-medium text-white/90">
                <span className="font-bold text-blue-400">{selectedRunIds.size}</span> run
                {selectedRunIds.size > 1 ? 's' : ''} selected
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setSelectedRunIds(new Set())}
                className="btn-ghost text-xs text-white/50 hover:text-white"
              >
                Clear Selection
              </button>

              <button
                onClick={handleCompareSelected}
                disabled={selectedRunIds.size < 2}
                className={`btn-gradient text-xs py-2 px-4 flex items-center gap-2 font-semibold shadow-lg ${
                  selectedRunIds.size < 2 ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                <SlidersHorizontal size={14} />
                Compare Selected Runs
                {selectedRunIds.size < 2 && (
                  <span className="text-[10px] text-white/60">(Select $\ge$ 2)</span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* New Experiment Run Modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="New Experiment Run">
        <form onSubmit={handleCreateRun} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Project *
            </label>
            <select
              value={createProjectId}
              onChange={(e) => setCreateProjectId(e.target.value)}
              className="glass-select w-full text-sm"
              required
            >
              <option value="">Select target project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Run Name *
            </label>
            <input
              type="text"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="e.g. resnet50-adamw-lr1e3"
              className="glass-input text-sm w-full"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                Entry Point Script
              </label>
              <input
                type="text"
                value={createEntryPoint}
                onChange={(e) => setCreateEntryPoint(e.target.value)}
                placeholder="train.py"
                className="glass-input text-sm font-mono w-full"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                Compute Tier
              </label>
              <select
                value={createComputeTier}
                onChange={(e) => setCreateComputeTier(e.target.value)}
                className="glass-select text-sm font-mono w-full"
              >
                <option value="cpu_small">CPU Small (2 vCPU, 4GB)</option>
                <option value="cpu_medium">CPU Medium (4 vCPU, 8GB)</option>
                <option value="gpu_t4">GPU NVIDIA T4 (16GB VRAM)</option>
                <option value="gpu_a10g">GPU NVIDIA A10G (24GB VRAM)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Description / Hypothesis
            </label>
            <textarea
              value={createDescription}
              onChange={(e) => setCreateDescription(e.target.value)}
              placeholder="Hypothesis or notes regarding this trial..."
              className="glass-input text-sm min-h-[80px] resize-none w-full"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="btn-ghost text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="btn-gradient text-sm flex items-center gap-2"
            >
              {creating ? 'Initializing Run...' : 'Start Run Tracking'}
            </button>
          </div>
        </form>
      </Modal>

      <SdkQuickstartModal
        isOpen={showSdkModal}
        onClose={() => setShowSdkModal(false)}
        projectId={selectedProjectId || projects[0]?.id || ''}
      />
    </div>
  );
}
