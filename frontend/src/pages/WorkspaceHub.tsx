import { useNavigate } from 'react-router-dom';
import { Layers, TrendingUp, GitFork, ArrowRight, Cpu, Zap, BookOpen } from 'lucide-react';
import Header from '../components/layout/Header';

// ── Task definitions with rich descriptions ────────────────────────────────
const TASKS = [
  {
    id: 'classification',
    icon: Layers,
    label: 'Classification',
    subtitle: 'Categorise data into classes',
    description:
      'Train a model to assign input data to one of several predefined categories. Ideal for spam detection, image recognition, disease diagnosis, and sentiment analysis.',
    gradient: 'from-blue-500/20 via-blue-600/10 to-transparent',
    border: 'border-blue-500/20',
    iconBg: 'bg-blue-500/15',
    iconColor: 'text-blue-400',
    glowColor: 'shadow-blue-500/10',
    examples: ['Email spam / not spam', 'Tumour malignant / benign', 'Handwritten digit 0–9'],
    algorithms: ['Random Forest', 'Gradient Boosting', 'SVM', 'Neural Network'],
  },
  {
    id: 'regression',
    icon: TrendingUp,
    label: 'Regression',
    subtitle: 'Predict continuous numeric values',
    description:
      'Learn a mapping from inputs to a real-valued output. Used for price forecasting, demand prediction, risk scoring, and any continuous quantity estimation.',
    gradient: 'from-emerald-500/20 via-emerald-600/10 to-transparent',
    border: 'border-emerald-500/20',
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-400',
    glowColor: 'shadow-emerald-500/10',
    examples: ['House price (sq ft → $)', 'Disease progression score', 'California housing values'],
    algorithms: ['Linear Regression', 'Ridge / Lasso', 'Random Forest', 'Gradient Boosting'],
  },
  {
    id: 'clustering',
    icon: GitFork,
    label: 'Clustering',
    subtitle: 'Discover hidden structure in data',
    description:
      'Find natural groupings in unlabelled data without predefined categories. Powerful for customer segmentation, anomaly detection, topic modelling, and data exploration.',
    gradient: 'from-purple-500/20 via-purple-600/10 to-transparent',
    border: 'border-purple-500/20',
    iconBg: 'bg-purple-500/15',
    iconColor: 'text-purple-400',
    glowColor: 'shadow-purple-500/10',
    examples: ['Customer segments by behaviour', 'Anomaly / outlier detection', 'Gene expression groups'],
    algorithms: ['K-Means', 'DBSCAN', 'Agglomerative', 'Gaussian Mixture'],
  },
];

const FEATURES = [
  { icon: Cpu,      label: 'Multi-Framework',  desc: 'sklearn · PyTorch · TensorFlow' },
  { icon: Zap,      label: 'Live Training',     desc: 'Real-time logs & metric charts' },
  { icon: BookOpen, label: 'Save & Compare',    desc: 'Auto-save experiments for analysis' },
];

export default function WorkspaceHub() {
  const navigate = useNavigate();

  return (
    <div>
      <Header title="Experiment Workspace" subtitle="Structured ML workflow — no code required" />
      <div className="p-8 animate-fade-in space-y-10">

        {/* Hero banner */}
        <div className="relative glass-card p-8 overflow-hidden border border-white/[0.06]">
          {/* Background glow */}
          <div className="absolute -top-20 -right-20 w-80 h-80 bg-blue-500/5 rounded-full blur-[80px] pointer-events-none" />
          <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-purple-500/5 rounded-full blur-[80px] pointer-events-none" />

          <div className="relative flex items-center justify-between flex-wrap gap-6">
            <div>
              <h2 className="text-2xl font-bold text-white mb-2">
                Replace Jupyter with a{' '}
                <span className="gradient-text">guided ML workflow</span>
              </h2>
              <p className="text-white/40 max-w-lg text-sm leading-relaxed">
                Choose a task type, pick your algorithm, tune hyperparameters, watch training
                live, and save your experiment — all in one structured workspace.
              </p>
              <div className="flex gap-6 mt-5">
                {FEATURES.map(f => (
                  <div key={f.label} className="flex items-center gap-2">
                    <f.icon size={15} className="text-blue-400/70" />
                    <div>
                      <p className="text-xs font-medium text-white/70">{f.label}</p>
                      <p className="text-[11px] text-white/30">{f.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Task selection */}
        <div>
          <h3 className="text-base font-semibold text-white/60 mb-1">Choose Your ML Task</h3>
          <p className="text-sm text-white/30 mb-5">Not sure which to pick? The description will guide you.</p>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {TASKS.map((task) => (
              <button
                key={task.id}
                onClick={() => navigate(`/workspace/new?task=${task.id}`)}
                className={`glass-card p-6 text-left group cursor-pointer transition-all duration-300
                  bg-gradient-to-br ${task.gradient} border ${task.border}
                  hover:shadow-xl ${task.glowColor} hover:-translate-y-1 hover:scale-[1.01]`}
              >
                {/* Header */}
                <div className="flex items-start justify-between mb-5">
                  <div className={`p-3 rounded-2xl ${task.iconBg}`}>
                    <task.icon size={26} className={task.iconColor} />
                  </div>
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity">
                    <ArrowRight size={18} className={task.iconColor} />
                  </span>
                </div>

                {/* Title */}
                <h4 className="text-lg font-bold text-white mb-0.5">{task.label}</h4>
                <p className={`text-xs font-medium mb-3 ${task.iconColor}`}>{task.subtitle}</p>

                {/* Description */}
                <p className="text-sm text-white/50 leading-relaxed mb-5">{task.description}</p>

                {/* Examples */}
                <div className="space-y-1.5 mb-5">
                  {task.examples.map(ex => (
                    <div key={ex} className="flex items-center gap-2 text-xs text-white/35">
                      <span className={`w-1 h-1 rounded-full ${task.iconColor} opacity-60`} />
                      {ex}
                    </div>
                  ))}
                </div>

                {/* Algorithms preview */}
                <div className="flex flex-wrap gap-1.5 pt-4 border-t border-white/[0.06]">
                  {task.algorithms.map(algo => (
                    <span key={algo}
                      className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${task.iconBg} ${task.iconColor}`}>
                      {algo}
                    </span>
                  ))}
                </div>

                {/* CTA */}
                <div className={`mt-5 flex items-center gap-2 text-sm font-semibold ${task.iconColor} group-hover:gap-3 transition-all`}>
                  Start {task.label} Workspace
                  <ArrowRight size={15} />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Info footer */}
        <div className="glass-card p-5 border border-white/[0.05] flex items-center gap-4">
          <div className="p-2.5 rounded-xl bg-blue-500/10">
            <BookOpen size={18} className="text-blue-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-white/60">Experiments are saved automatically</p>
            <p className="text-xs text-white/30 mt-0.5">
              Every session creates an experiment record you can compare in the{' '}
              <button onClick={() => navigate('/compare')} className="text-blue-400 hover:underline">
                Comparison Dashboard
              </button>
              . All training metrics and logs are preserved.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
