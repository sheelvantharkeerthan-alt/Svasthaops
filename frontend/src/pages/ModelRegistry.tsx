import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus, Box, Search, CheckCircle, Clock, Archive,
  Layers, TrendingUp, Cpu, Star, ArrowUpRight,
} from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import EmptyState from '../components/common/EmptyState';
import { modelsAPI, projectsAPI } from '../services/api';
import type { MLModel, Project } from '../types';
import toast from 'react-hot-toast';

// ── Constants ──────────────────────────────────────────────────────────────
const FRAMEWORK_COLORS: Record<string, string> = {
  sklearn:    'bg-orange-500/10 text-orange-300 border-orange-500/20',
  pytorch:    'bg-red-500/10 text-red-300 border-red-500/20',
  tensorflow: 'bg-amber-500/10 text-amber-300 border-amber-500/20',
  xgboost:    'bg-green-500/10 text-green-300 border-green-500/20',
  lightgbm:   'bg-lime-500/10 text-lime-300 border-lime-500/20',
  catboost:   'bg-yellow-500/10 text-yellow-300 border-yellow-500/20',
  onnx:       'bg-blue-500/10 text-blue-300 border-blue-500/20',
  custom:     'bg-purple-500/10 text-purple-300 border-purple-500/20',
};

const FRAMEWORKS = ['sklearn', 'pytorch', 'tensorflow', 'xgboost', 'lightgbm', 'catboost', 'onnx', 'custom'];

// ── Stage pill ─────────────────────────────────────────────────────────────
function StagePill({ stage }: { stage?: string }) {
  const cfg: Record<string, { label: string; style: string }> = {
    production: { label: '● Production', style: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25' },
    staging:    { label: '● Staging',    style: 'bg-blue-500/15 text-blue-300 border border-blue-500/25' },
    archived:   { label: '● Archived',   style: 'bg-slate-500/15 text-slate-400 border border-slate-500/20' },
    none:       { label: '● Undeployed', style: 'bg-white/[0.04] text-white/25 border border-white/[0.07]' },
  };
  const s = cfg[stage || 'none'] || cfg.none;
  return <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${s.style}`}>{s.label}</span>;
}

// ── Model card ─────────────────────────────────────────────────────────────
function ModelCard({ model, onClick }: { model: MLModel; onClick: () => void }) {
  const hasProd    = !!(model as any).production_version;
  const hasStaging = !!(model as any).staging_version;
  const stage      = hasProd ? 'production' : hasStaging ? 'staging' : 'none';

  return (
    <div
      onClick={onClick}
      className="glass-card p-6 cursor-pointer group hover:-translate-y-1 hover:shadow-xl transition-all duration-300 animate-fade-in"
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${hasProd ? 'bg-emerald-500/10' : 'bg-white/[0.05]'}`}>
            <Box size={20} className={hasProd ? 'text-emerald-400' : 'text-white/40'} />
          </div>
          <StagePill stage={stage} />
        </div>
        <span className={`text-xs px-2.5 py-1 rounded-lg border font-medium ${FRAMEWORK_COLORS[model.framework] || FRAMEWORK_COLORS.custom}`}>
          {model.framework}
        </span>
      </div>

      {/* Name */}
      <h3 className="text-base font-semibold text-white/90 mb-1 group-hover:text-white transition-colors">
        {model.name}
      </h3>
      <p className="text-sm text-white/30 line-clamp-2 mb-5 min-h-[40px]">
        {model.description || 'No description'}
      </p>

      {/* Version badges */}
      <div className="flex flex-wrap gap-2 mb-4">
        {(model as any).production_version && (
          <span className="text-[11px] bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded-md font-mono">
            🚀 v{(model as any).production_version} prod
          </span>
        )}
        {(model as any).staging_version && (
          <span className="text-[11px] bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded-md font-mono">
            🧪 v{(model as any).staging_version} staging
          </span>
        )}
        {!(model as any).production_version && !(model as any).staging_version && model.latest_version && (
          <span className="text-[11px] bg-white/[0.05] text-white/30 px-2 py-0.5 rounded-md font-mono">
            v{model.latest_version} latest
          </span>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-4 border-t border-white/[0.04]">
        <span className="text-xs text-white/25">
          {model.version_count} version{model.version_count !== 1 ? 's' : ''}
        </span>
        <span className="text-xs text-white/20">
          {model.created_at ? new Date(model.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : '—'}
        </span>
      </div>
    </div>
  );
}

// ── Summary stats ──────────────────────────────────────────────────────────
function RegistryStats({ models }: { models: MLModel[] }) {
  const total      = models.length;
  const prod       = models.filter(m => (m as any).production_version).length;
  const staging    = models.filter(m => (m as any).staging_version).length;
  const totalVers  = models.reduce((s, m) => s + m.version_count, 0);
  const frameworks = new Set(models.map(m => m.framework)).size;

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
      {[
        { label: 'Total Models',   value: total,      color: 'text-white/70',   icon: Box },
        { label: 'In Production',  value: prod,       color: 'text-emerald-400', icon: CheckCircle },
        { label: 'In Staging',     value: staging,    color: 'text-blue-400',   icon: Layers },
        { label: 'Total Versions', value: totalVers,  color: 'text-purple-400', icon: Star },
        { label: 'Frameworks',     value: frameworks, color: 'text-amber-400',  icon: Cpu },
      ].map(s => (
        <div key={s.label} className="glass-card p-3 text-center">
          <p className={`text-2xl font-bold font-mono ${s.color}`}>{s.value}</p>
          <p className="text-[11px] text-white/30 mt-0.5">{s.label}</p>
        </div>
      ))}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function ModelRegistry() {
  const navigate = useNavigate();
  const [models, setModels]   = useState<MLModel[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterProject, setFilterProject] = useState('');
  const [filterFramework, setFilterFramework] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [search, setSearch]   = useState('');

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName]           = useState('');
  const [description, setDesc]    = useState('');
  const [projectId, setProjectId] = useState('');
  const [framework, setFramework] = useState('sklearn');
  const [creating, setCreating]   = useState(false);

  const load = useCallback(async () => {
    try {
      const [mRes, pRes] = await Promise.all([modelsAPI.getAll(filterProject || undefined), projectsAPI.getAll()]);
      setModels(mRes.data);
      setProjects(pRes.data);
      if (pRes.data.length > 0 && !projectId) setProjectId(pRes.data[0].id);
    } catch { toast.error('Failed to load registry'); }
    finally { setLoading(false); }
  }, [filterProject]);

  useEffect(() => { load(); }, [filterProject]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !projectId) return toast.error('Name and project required');
    setCreating(true);
    try {
      const { data } = await modelsAPI.create({ name: name.trim(), description: description.trim(), project_id: projectId, framework });
      toast.success('Model registered!');
      setShowCreate(false);
      setName(''); setDesc('');
      navigate(`/models/${data.id}`);
    } catch (err: any) { toast.error(err.response?.data?.detail || 'Failed'); }
    finally { setCreating(false); }
  };

  // Client-side filter / search
  const visible = models.filter(m => {
    if (filterFramework && m.framework !== filterFramework) return false;
    if (filterStage === 'production' && !(m as any).production_version) return false;
    if (filterStage === 'staging' && !(m as any).staging_version) return false;
    if (filterStage === 'undeployed' && ((m as any).production_version || (m as any).staging_version)) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!m.name.toLowerCase().includes(q) && !(m.description || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });

  if (loading) return (
    <div><Header title="Model Registry" />
      <div className="flex items-center justify-center h-96">
        <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
      </div>
    </div>
  );

  return (
    <div>
      <Header title="Model Registry" subtitle="Version, stage and promote your ML models" />
      <div className="p-8 animate-fade-in">

        <RegistryStats models={models} />

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search models…" className="glass-input pl-9 text-sm w-full" />
          </div>
          <select value={filterProject} onChange={e => setFilterProject(e.target.value)} className="glass-select text-sm">
            <option value="">All Projects</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select value={filterFramework} onChange={e => setFilterFramework(e.target.value)} className="glass-select text-sm">
            <option value="">All Frameworks</option>
            {FRAMEWORKS.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          <select value={filterStage} onChange={e => setFilterStage(e.target.value)} className="glass-select text-sm">
            <option value="">All Stages</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="undeployed">Undeployed</option>
          </select>
          <button onClick={() => setShowCreate(true)} className="btn-gradient text-sm ml-auto">
            <Plus size={15} /> Register Model
          </button>
        </div>

        {/* Grid */}
        {visible.length === 0 ? (
          <EmptyState
            icon={Box}
            title={models.length === 0 ? 'No models registered' : 'No models match filters'}
            description={models.length === 0
              ? 'Register your first model or promote a trained version from Experiments'
              : 'Try adjusting your search or filters'}
            action={models.length === 0
              ? <button onClick={() => setShowCreate(true)} className="btn-gradient text-sm"><Plus size={15} /> Register Model</button>
              : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visible.map(m => (
              <ModelCard key={m.id} model={m} onClick={() => navigate(`/models/${m.id}`)} />
            ))}
          </div>
        )}
      </div>

      {/* Register modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Register New Model" maxWidth="max-w-lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Project *</label>
              <select value={projectId} onChange={e => setProjectId(e.target.value)} className="glass-select w-full text-sm" required>
                <option value="">Select project</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Framework</label>
              <select value={framework} onChange={e => setFramework(e.target.value)} className="glass-select w-full text-sm">
                {FRAMEWORKS.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-white/40 mb-1.5">Model Name *</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. fraud-detector" className="glass-input text-sm" required />
          </div>
          <div>
            <label className="block text-xs font-medium text-white/40 mb-1.5">Description</label>
            <textarea value={description} onChange={e => setDesc(e.target.value)}
              placeholder="What does this model do?" rows={3} className="glass-input text-sm resize-none" />
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost text-sm">Cancel</button>
            <button type="submit" disabled={creating} className="btn-gradient text-sm">
              {creating ? 'Registering…' : <><Box size={14} /> Register Model</>}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
