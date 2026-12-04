import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  Terminal,
  Code,
  Cpu,
  Layers,
  ExternalLink,
  BookOpen
} from 'lucide-react';

interface SdkQuickstartModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  runId?: string;
}

export const SdkQuickstartModal: React.FC<SdkQuickstartModalProps> = ({
  isOpen,
  onClose,
  projectId,
  runId,
}) => {
  const [activeTab, setActiveTab] = useState<'quickstart' | 'sklearn' | 'pytorch' | 'curl'>('quickstart');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const currentProjectId = projectId || 'my_project_id';

  const snippets = {
    quickstart: `# 1. Install the SvasthaOps Python SDK
# pip install svasthaops  (or pip install -e ./sdk)

import svastha

# 2. Track your training with automatic context management
with svastha.init(
    project_id="${currentProjectId}",
    run_name="Training-Experiment-1",
    hyperparameters={
        "learning_rate": 0.001,
        "batch_size": 32,
        "optimizer": "AdamW"
    },
    tags=["production", "vision", "sdk"]
) as run:
    # 3. Configure a real-time watchdog alert rule
    run.set_alert_rule(
        metric_name="val_loss",
        condition=">",
        threshold=2.0,
        severity="warning"
    )

    # 4. Stream metrics inside your training loop
    for step in range(1, 101):
        # Simulated metrics
        loss = 1.0 / (step * 0.1 + 1)
        accuracy = min(0.98, 0.5 + step * 0.005)

        run.log({"loss": loss, "val_accuracy": accuracy}, step=step)

    # 5. Log output models and artifacts
    run.log_artifact("weights/best_model.pt", artifact_type="model")
`,

    sklearn: `import svastha
from sklearn.ensemble import RandomForestClassifier
from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split

# 1. Enable automated Scikit-Learn autologging
svastha.sklearn.autolog(project_id="${currentProjectId}")

# 2. Train standard Scikit-Learn model
X, y = load_iris(return_X_y=True)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2)

clf = RandomForestClassifier(n_estimators=100, max_depth=5, random_state=42)
clf.fit(X_train, y_train)  # Automatically logs parameters, metrics, & serializes model artifact!
`,

    pytorch: `import torch
import torch.nn as nn
import svastha
from svastha.autolog.pytorch import SvasthaPyTorchCallback

# 1. Initialize PyTorch training callback
callback = SvasthaPyTorchCallback(
    project_id="${currentProjectId}",
    run_name="PyTorch-ResNet50",
    hyperparameters={"lr": 0.0005, "epochs": 10}
)

# 2. Training Loop Integration
for epoch in range(1, 11):
    # Simulated training step
    train_loss = 0.85 / epoch
    callback.on_batch_end(step=epoch * 100, metrics={"train_loss": train_loss})

    # Simulated validation step
    val_loss = 0.90 / epoch
    val_acc = 0.70 + (epoch * 0.025)
    callback.on_epoch_end(epoch=epoch, metrics={"val_loss": val_loss, "val_accuracy": val_acc})

# 3. Finalize run
callback.on_train_end(status="completed")
`,

    curl: `#!/bin/bash
BASE_URL="http://127.0.0.1:8000/api/v1"
PROJECT_ID="${currentProjectId}"

# 1. Create Experiment Run
RUN_RESP=$(curl -s -X POST "$BASE_URL/experiments/$PROJECT_ID/runs" \\
  -H "Content-Type: application/json" \\
  -d '{"project_id": "'$PROJECT_ID'", "name": "REST-Ingested-Run", "hyperparameters": {"lr": 0.001}}')

RUN_ID=$(echo $RUN_RESP | jq -r .run_id)
echo "Started Run: $RUN_ID"

# 2. Ingest Metric Points
curl -s -X POST "$BASE_URL/experiments/$PROJECT_ID/runs/$RUN_ID/metrics" \\
  -H "Content-Type: application/json" \\
  -d '{
    "points": [
      {"run_id": "'$RUN_ID'", "metric_name": "loss", "value": 0.35, "step": 1},
      {"run_id": "'$RUN_ID'", "metric_name": "accuracy", "value": 0.91, "step": 1}
    ]
  }'

# 3. Finalize Run
curl -s -X POST "$BASE_URL/experiments/$PROJECT_ID/runs/$RUN_ID/finalize" \\
  -H "Content-Type: application/json" \\
  -d '{"status": "completed", "exit_code": 0}'
`
  };

  const copyCode = () => {
    navigator.clipboard.writeText(snippets[activeTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-100">SvasthaOps Python SDK & External Ingestion</h2>
              <p className="text-xs text-slate-400">Track and stream experiments from any external script or cluster</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 px-6 pt-3 border-b border-slate-800 bg-slate-950/40">
          <button
            onClick={() => setActiveTab('quickstart')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-t-lg transition border-b-2 ${
              activeTab === 'quickstart'
                ? 'border-indigo-500 text-indigo-400 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/30'
            }`}
          >
            <Code className="w-3.5 h-3.5" />
            Python SDK Quickstart
          </button>
          <button
            onClick={() => setActiveTab('sklearn')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-t-lg transition border-b-2 ${
              activeTab === 'sklearn'
                ? 'border-indigo-500 text-indigo-400 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/30'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Scikit-Learn Autolog
          </button>
          <button
            onClick={() => setActiveTab('pytorch')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-t-lg transition border-b-2 ${
              activeTab === 'pytorch'
                ? 'border-indigo-500 text-indigo-400 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/30'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            PyTorch & Lightning
          </button>
          <button
            onClick={() => setActiveTab('curl')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-t-lg transition border-b-2 ${
              activeTab === 'curl'
                ? 'border-indigo-500 text-indigo-400 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/30'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            cURL / REST API
          </button>
        </div>

        {/* Code View Area */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-400">
              Target Project: <span className="font-mono text-indigo-300 font-semibold">{currentProjectId}</span>
            </div>
            <button
              onClick={copyCode}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition shadow"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Code Snippet</span>
                </>
              )}
            </button>
          </div>

          <div className="relative rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200 overflow-x-auto shadow-inner">
            <pre>{snippets[activeTab]}</pre>
          </div>

          <div className="flex items-start gap-3 p-3 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-slate-300">
            <BookOpen className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-100">Zero Configuration Fallback:</span> You can also set environment variables <code className="bg-slate-800 px-1 py-0.5 rounded text-indigo-300 font-mono">SVASTHA_API_URL</code> and <code className="bg-slate-800 px-1 py-0.5 rounded text-indigo-300 font-mono">SVASTHA_PROJECT_ID</code> in your SLURM, Docker, or Jupyter cluster to track runs without modifying code arguments.
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-slate-800 bg-slate-900/90 text-xs text-slate-400">
          <span>Package: <code className="text-indigo-400 font-mono">svasthaops v0.1.0</code></span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
