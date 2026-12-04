import { useState, useEffect } from 'react';
import { modelsAPI, projectsAPI } from '../../services/api';
import { deploymentsAPI } from '../../services/api';
import type { MLModel, ModelVersion, Project } from '../../types';
import { Rocket, ChevronRight, Check, Server, Cpu, Settings, ArrowLeft, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface Props {
  models: MLModel[];
  projects: Project[];
  onClose: () => void;
  onSuccess: (deploymentId: string) => void;
}

const MEMORY_OPTIONS = [128, 256, 512, 1024, 2048, 4096];
const FRAMEWORK_COLORS: Record<string, string> = {
  sklearn: 'text-orange-300', pytorch: 'text-red-300',
  tensorflow: 'text-amber-300', custom: 'text-purple-300',
  onnx: 'text-blue-300', xgboost: 'text-green-300',
};

const STEPS = ['Model', 'Version', 'Configure', 'Launch'];

function StepDots({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const done = current > step;
        const active = current === step;
        return (
          <div key={step} className="flex items-center">
            <div className="flex flex-col items-center">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300
                ${done ? 'bg-emerald-500 text-white' : active ? 'bg-blue-500 text-white' : 'bg-white/[0.06] text-white/25'}`}>
                {done ? <Check size={12} /> : step}
              </div>
              <span className={`text-[10px] mt-1 font-medium whitespace-nowrap transition-colors ${active ? 'text-blue-400' : done ? 'text-emerald-400' : 'text-white/20'}`}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && <div className={`w-10 h-px mb-4 mx-1 ${done ? 'bg-emerald-500/40' : 'bg-white/[0.06]'}`} />}
          </div>
        );
      })}
    </div>
  );
}

export default function DeployWizard({ models, projects, onClose, onSuccess }: Props) {
  const [step, setStep] = useState(1);

  // Step 1 — model
  const [selectedModel, setSelectedModel] = useState<MLModel | null>(null);
  const [filterProject, setFilterProject] = useState('');

  // Step 2 — version
  const [versions, setVersions] = useState<ModelVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<ModelVersion | null>(null);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Step 3 — config
  const [depName, setDepName] = useState('');
  const [depDesc, setDepDesc] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [port, setPort] = useState(8080);
  const [replicas, setReplicas] = useState(1);
  const [memoryMb, setMemoryMb] = useState(512);
  const [cpuLimit, setCpuLimit] = useState(1.0);
  const [envKey, setEnvKey] = useState('');
  const [envVal, setEnvVal] = useState('');
  const [envVars, setEnvVars] = useState<Record<string, string>>({});

  // Step 4 — launching
  const [launching, setLaunching] = useState(false);

  // Auto-name
  useEffect(() => {
    if (selectedModel && selectedVersion) {
      setDepName(`${selectedModel.name}-v${selectedVersion.version}`);
    }
  }, [selectedModel, selectedVersion]);

  // Load versions when model selected
  useEffect(() => {
    if (!selectedModel) return;
    setLoadingVersions(true);
    modelsAPI.getVersions(selectedModel.id).then(r => {
      setVersions(r.data);
      // Auto-select staging/production version
      const best = r.data.find(v => v.stage === 'staging') || r.data.find(v => v.stage === 'production');
      if (best) setSelectedVersion(best);
    }).finally(() => setLoadingVersions(false));
  }, [selectedModel]);

  const filteredModels = filterProject
    ? models.filter(m => m.project_id === filterProject)
    : models;

  const handleLaunch = async () => {
    if (!selectedModel || !selectedVersion || !projectId) return;
    setLaunching(true);
    try {
      const { data } = await deploymentsAPI.create({
        name: depName,
        description: depDesc,
        model_id: selectedModel.id,
        version_id: selectedVersion.id,
        project_id: projectId,
        port,
        replicas,
        memory_mb: memoryMb,
        cpu_limit: cpuLimit,
        env_vars: envVars,
      });
      toast.success('Deployment started!');
      onSuccess(data.id);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Deployment failed');
      setLaunching(false);
    }
  };

  const STAGE_BADGE: Record<string, string> = {
    production: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25',
    staging:    'bg-blue-500/15 text-blue-300 border border-blue-500/25',
    none:       'bg-white/[0.05] text-white/35 border border-white/[0.08]',
    archived:   'bg-slate-500/15 text-slate-400 border border-slate-500/20',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl glass-card p-0 border border-white/10 animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-500/10">
              <Rocket size={18} className="text-blue-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">New Deployment</h2>
              <p className="text-xs text-white/30">Turn a model version into a live API</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/[0.05] text-white/40 hover:text-white/70 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="px-7 py-6">
          <StepDots current={step} />

          {/* ── Step 1: Select Model ── */}
          {step === 1 && (
            <div className="space-y-4">
              <select value={filterProject} onChange={e => setFilterProject(e.target.value)} className="glass-select text-sm w-full">
                <option value="">All Projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>

              {filteredModels.length === 0 ? (
                <p className="text-center py-8 text-white/25 text-sm">No models found. Register a model first.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {filteredModels.map(m => (
                    <button key={m.id} onClick={() => setSelectedModel(m)}
                      className={`w-full glass-card p-4 text-left flex items-center gap-3 transition-all border-2
                        ${selectedModel?.id === m.id ? 'border-blue-500/40 bg-blue-500/[0.04]' : 'border-transparent hover:border-white/10'}`}>
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0
                        ${selectedModel?.id === m.id ? 'border-blue-500 bg-blue-500' : 'border-white/20'}`}>
                        {selectedModel?.id === m.id && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-white/80 text-sm">{m.name}</span>
                          <span className={`text-[10px] font-medium ${FRAMEWORK_COLORS[m.framework] || 'text-white/40'}`}>{m.framework}</span>
                        </div>
                        <p className="text-xs text-white/35 mt-0.5">
                          {m.version_count} version{m.version_count !== 1 ? 's' : ''}
                          {m.production_version && ` · prod: v${m.production_version}`}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button onClick={() => { if (selectedModel) setStep(2); else toast.error('Select a model'); }}
                  disabled={!selectedModel} className="btn-gradient text-sm">
                  Continue <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* ── Step 2: Select Version ── */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="glass-card p-3 flex items-center gap-3 border border-blue-500/15 bg-blue-500/[0.04]">
                <Server size={14} className="text-blue-400 flex-shrink-0" />
                <span className="text-sm text-white/60">Model: <span className="text-white/80 font-medium">{selectedModel?.name}</span></span>
              </div>

              {loadingVersions ? (
                <div className="flex items-center justify-center py-10">
                  <div className="w-6 h-6 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                </div>
              ) : versions.length === 0 ? (
                <p className="text-center py-8 text-white/25 text-sm">No versions for this model. Add a version first.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {versions.map(v => {
                    const isDeployable = v.stage === 'staging' || v.stage === 'production';
                    return (
                      <button key={v.id} onClick={() => isDeployable && setSelectedVersion(v)}
                        disabled={!isDeployable}
                        className={`w-full glass-card p-4 text-left flex items-start gap-3 transition-all border-2
                          ${!isDeployable ? 'opacity-40 cursor-not-allowed' : ''}
                          ${selectedVersion?.id === v.id ? 'border-blue-500/40 bg-blue-500/[0.04]' : 'border-transparent hover:border-white/10'}`}>
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5
                          ${selectedVersion?.id === v.id ? 'border-blue-500 bg-blue-500' : 'border-white/20'}`}>
                          {selectedVersion?.id === v.id && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-sm text-white/80">v{v.version}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STAGE_BADGE[v.stage]}`}>{v.stage}</span>
                            {!isDeployable && <span className="text-[10px] text-amber-400">Promote to staging first</span>}
                          </div>
                          <p className="text-xs text-white/35 mt-0.5">{v.description || 'No description'}</p>
                          <div className="flex flex-wrap gap-2 mt-1.5">
                            {Object.entries(v.metrics || {})
                              .filter(([k, val]) => typeof val === 'number' && ['accuracy','f1_score','r2_score','roc_auc'].includes(k))
                              .slice(0, 3)
                              .map(([k, val]) => (
                                <span key={k} className="text-[10px] font-mono text-white/35">
                                  {k}: {(val as number).toFixed(3)}
                                </span>
                              ))}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-between pt-2">
                <button onClick={() => setStep(1)} className="btn-ghost text-sm"><ArrowLeft size={14} /> Back</button>
                <button onClick={() => { if (selectedVersion) setStep(3); else toast.error('Select a version'); }}
                  disabled={!selectedVersion} className="btn-gradient text-sm">
                  Configure <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* ── Step 3: Configure ── */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Deployment Name</label>
                  <input value={depName} onChange={e => setDepName(e.target.value)} className="glass-input text-sm w-full" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Project</label>
                  <select value={projectId} onChange={e => setProjectId(e.target.value)} className="glass-select w-full text-sm">
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Port</label>
                  <input type="number" value={port} min={1024} max={65535}
                    onChange={e => setPort(parseInt(e.target.value))} className="glass-input text-sm font-mono w-full" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Replicas — <span className="text-white/60">{replicas}</span></label>
                  <input type="range" min={1} max={5} value={replicas}
                    onChange={e => setReplicas(parseInt(e.target.value))} className="w-full accent-blue-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Memory</label>
                  <select value={memoryMb} onChange={e => setMemoryMb(parseInt(e.target.value))} className="glass-select w-full text-sm">
                    {MEMORY_OPTIONS.map(m => <option key={m} value={m}>{m >= 1024 ? `${m/1024}GB` : `${m}MB`}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">CPU Limit — <span className="text-white/60">{cpuLimit} vCPU</span></label>
                  <input type="range" min={0.5} max={4} step={0.5} value={cpuLimit}
                    onChange={e => setCpuLimit(parseFloat(e.target.value))} className="w-full accent-blue-500" />
                </div>
              </div>

              {/* Env vars */}
              <div>
                <label className="block text-xs font-medium text-white/40 mb-2">Environment Variables</label>
                <div className="flex gap-2 mb-2">
                  <input value={envKey} onChange={e => setEnvKey(e.target.value)}
                    placeholder="KEY" className="glass-input text-xs font-mono flex-1" />
                  <input value={envVal} onChange={e => setEnvVal(e.target.value)}
                    placeholder="value" className="glass-input text-xs flex-1" />
                  <button onClick={() => {
                    if (!envKey.trim()) return;
                    setEnvVars(v => ({ ...v, [envKey.trim()]: envVal }));
                    setEnvKey(''); setEnvVal('');
                  }} className="btn-ghost text-xs px-3">Add</button>
                </div>
                {Object.keys(envVars).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(envVars).map(([k, v]) => (
                      <span key={k} className="flex items-center gap-1 text-[11px] bg-white/[0.05] text-white/50 px-2 py-0.5 rounded-md font-mono">
                        {k}={v}
                        <button onClick={() => setEnvVars(ev => { const n={...ev}; delete n[k]; return n; })}
                          className="text-white/30 hover:text-red-400 ml-1">×</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-between pt-2">
                <button onClick={() => setStep(2)} className="btn-ghost text-sm"><ArrowLeft size={14} /> Back</button>
                <button onClick={() => setStep(4)} className="btn-gradient text-sm">
                  Review <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* ── Step 4: Launch ── */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="glass-card p-5 border border-blue-500/15 bg-blue-500/[0.03] space-y-3">
                <h3 className="text-sm font-semibold text-white/60">Deployment Summary</h3>
                {[
                  ['Name',     depName],
                  ['Model',    `${selectedModel?.name} v${selectedVersion?.version}`],
                  ['Framework', selectedModel?.framework],
                  ['Stage',    selectedVersion?.stage],
                  ['Port',     `:${port}`],
                  ['Replicas', `${replicas}x`],
                  ['Memory',   `${memoryMb >= 1024 ? memoryMb/1024+'GB' : memoryMb+'MB'}`],
                  ['CPU',      `${cpuLimit} vCPU`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between text-sm">
                    <span className="text-white/40">{k}</span>
                    <span className="text-white/70 font-medium font-mono">{v}</span>
                  </div>
                ))}
              </div>

              <div className="glass-card p-4 border border-emerald-500/15 bg-emerald-500/[0.03]">
                <p className="text-xs text-white/50 leading-relaxed">
                  Deploying will: <span className="text-emerald-400">generate a FastAPI inference service</span> →
                  create a Dockerfile → build the image → start the container.
                  Your model will be accessible at <code className="font-mono text-blue-400/80">http://localhost:{port}/predict</code>
                </p>
              </div>

              <div className="flex justify-between pt-2">
                <button onClick={() => setStep(3)} disabled={launching} className="btn-ghost text-sm"><ArrowLeft size={14} /> Back</button>
                <button onClick={handleLaunch} disabled={launching} className="btn-gradient text-sm px-6">
                  {launching
                    ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Launching…</>
                    : <><Rocket size={15} /> Launch Deployment</>}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
