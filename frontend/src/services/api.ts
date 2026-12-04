import axios from 'axios';
import type {
  User, Project, Experiment, MetricRecord,
  MLModel, ModelVersion, LoginResponse, RegisterResponse,
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

// Auto-attach JWT token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('mlops_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle 401 responses
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('mlops_token');
      localStorage.removeItem('mlops_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// ---- Auth ----
export const authAPI = {
  register: (data: { email: string; password: string; full_name: string }) =>
    api.post<RegisterResponse>('/auth/register', data),

  login: (data: { email: string; password: string }) =>
    api.post<LoginResponse>('/auth/login', data),

  getMe: () => api.get<User>('/auth/me'),
};

// ---- Projects ----
export const projectsAPI = {
  getAll: () => api.get<Project[]>('/projects'),

  create: (data: { name: string; description?: string }) =>
    api.post<Project>('/projects', data),

  getById: (id: string) => api.get<Project>(`/projects/${id}`),

  update: (id: string, data: { name?: string; description?: string }) =>
    api.put<Project>(`/projects/${id}`, data),

  delete: (id: string) => api.delete(`/projects/${id}`),
};

// ---- Experiments ----
export const experimentsAPI = {
  create: (data: { name: string; description?: string; project_id: string; params?: Record<string, any>; tags?: string[] }) =>
    api.post<Experiment>('/experiments', data),

  getById: (id: string) => api.get<Experiment>(`/experiments/${id}`),

  updateStatus: (id: string, status: string) =>
    api.put<Experiment>(`/experiments/${id}/status`, { status }),

  logMetric: (id: string, data: { key: string; value: number; step?: number }) =>
    api.post(`/experiments/${id}/metrics`, data),

  logParam: (id: string, data: { key: string; value: any }) =>
    api.post(`/experiments/${id}/params`, data),

  getMetrics: (id: string, key?: string) =>
    api.get<MetricRecord[]>(`/experiments/${id}/metrics`, { params: key ? { key } : {} }),

  delete: (id: string) => api.delete(`/experiments/${id}`),

  // Phase 4 — Tracking
  getAll: (projectId?: string, status?: string, tag?: string, search?: string) =>
    api.get<Experiment[]>('/experiments', {
      params: { project_id: projectId, status, tag, search },
    }),

  getHistory:   (id: string) => api.get<Record<string, any[]>>(`/experiments/${id}/history`),
  getSnapshot:  (id: string) => api.get(`/experiments/${id}/snapshot`),
  getNotes:     (id: string) => api.get<any[]>(`/experiments/${id}/notes`),
  addNote:      (id: string, text: string) => api.post(`/experiments/${id}/notes`, { text }),
  getArtifacts: (id: string) => api.get<any[]>(`/experiments/${id}/artifacts`),

  // Phase 0/1 — Comprehensive Run Catalog APIs
  getRuns: (projectId: string, params?: { status?: string; search?: string; sort_by?: string; sort_order?: string; limit?: number; skip?: number; tag?: string }) =>
    api.get<any[]>(`/experiments/${projectId}/runs`, { params }),
  getRunById: (projectId: string, runId: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}`),
  deleteRun: (projectId: string, runId: string) =>
    api.delete<{ success: boolean; run_id: string }>(`/experiments/${projectId}/runs/${runId}`),
  getRunMetrics: (projectId: string, runId: string, metricName?: string) =>
    api.get<any[]>(`/experiments/${projectId}/runs/${runId}/metrics`, { params: metricName ? { metric_name: metricName } : {} }),

  // Phase 5 — Console Log Streaming & Tailing
  getLogs: (id: string, params?: { tail?: number; offset?: number; search?: string; level?: string }) =>
    api.get<any>(`/experiments/${id}/logs`, { params }),
  getRunLogs: (projectId: string, runId: string, params?: { tail?: number; offset?: number; search?: string; level?: string }) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/logs`, { params }),
  appendLogs: (projectId: string, runId: string, logText: string, level = 'info') =>
    api.post<any>(`/experiments/${projectId}/runs/${runId}/logs`, { log_text: logText, level }),
  downloadLogs: (projectId: string, runId: string) =>
    fetch(`/api/v1/experiments/${projectId}/runs/${runId}/logs/download`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    }).then(r => r.blob()),

  // Phase 6 — Tagging, Metadata & Run Grouping
  patchTags: (projectId: string, runId: string, add?: string[], remove?: string[]) =>
    api.patch<any>(`/experiments/${projectId}/runs/${runId}/tags`, { add, remove }),
  setTags: (projectId: string, runId: string, tags: string[]) =>
    api.put<any>(`/experiments/${projectId}/runs/${runId}/tags`, { tags }),
  getProjectTags: (projectId: string) =>
    api.get<{ project_id: string; tags: { tag: string; count: number }[]; total_distinct: number }>(
      `/experiments/${projectId}/tags`
    ),
  patchMetadata: (projectId: string, runId: string, metadata: Record<string, any>) =>
    api.patch<any>(`/experiments/${projectId}/runs/${runId}/metadata`, { metadata }),
  getRunsGrouped: (projectId: string, status?: string) =>
    api.get<any>(`/experiments/${projectId}/runs/grouped`, { params: status ? { status } : {} }),

  // Phase 7 — Notes, Hypotheses & Line Comments
  getRunNotes: (projectId: string, runId: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/notes`),
  addRunNote: (projectId: string, runId: string, text: string, type = 'note', author?: string) =>
    api.post<any>(`/experiments/${projectId}/runs/${runId}/notes`, { text, type, author }),
  deleteRunNote: (projectId: string, runId: string, noteIndex: number) =>
    api.delete<any>(`/experiments/${projectId}/runs/${runId}/notes/${noteIndex}`),

  getHypothesis: (projectId: string, runId: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/hypothesis`),
  setHypothesis: (projectId: string, runId: string, data: { reasoning?: string; expected_metrics?: Record<string, any>; expected_outcome?: string }) =>
    api.put<any>(`/experiments/${projectId}/runs/${runId}/hypothesis`, data),

  getAnnotations: (projectId: string, runId: string, metricName?: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/annotations`, { params: metricName ? { metric_name: metricName } : {} }),
  addAnnotation: (projectId: string, runId: string, metricName: string, step: number, text: string, author?: string) =>
    api.post<any>(`/experiments/${projectId}/runs/${runId}/annotations`, { metric_name: metricName, step, text, author }),
  deleteAnnotation: (projectId: string, runId: string, annIndex: number) =>
    api.delete<any>(`/experiments/${projectId}/runs/${runId}/annotations/${annIndex}`),

  getLogComments: (projectId: string, runId: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/log-comments`),
  addLogComment: (projectId: string, runId: string, lineNumber: number, text: string, lineExcerpt?: string, author?: string) =>
    api.post<any>(`/experiments/${projectId}/runs/${runId}/log-comments`, { line_number: lineNumber, text, line_excerpt: lineExcerpt, author }),

  // Phase 8 — Comparison Hand-off & Multi-run Diff
  compareRuns: (projectId: string, runIds: string[]) =>
    api.post<any>(`/experiments/${projectId}/runs/compare`, { run_ids: runIds }),
  getCompareRuns: (projectId: string, runIds: string[]) =>
    api.get<any>(`/experiments/${projectId}/runs/compare`, { params: { run_ids: runIds.join(',') } }),

  // Phase 9 — Alerts & Notifications Integration
  getAlertRules: (projectId: string, runId: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/alerts`),
  addAlertRule: (projectId: string, runId: string, rule: { metric_name: string; condition?: string; threshold?: number; severity?: string; action?: string }) =>
    api.post<any>(`/experiments/${projectId}/runs/${runId}/alerts`, rule),
  deleteAlertRule: (projectId: string, runId: string, ruleId: string) =>
    api.delete<any>(`/experiments/${projectId}/runs/${runId}/alerts/${ruleId}`),
  getAlertIncidents: (projectId: string, runId: string) =>
    api.get<any>(`/experiments/${projectId}/runs/${runId}/incidents`),
  testAlert: (projectId: string, runId: string, metricName?: string, value?: number, step?: number) =>
    api.post<any>(`/experiments/${projectId}/runs/${runId}/test-alert`, { metric_name: metricName, value, step }),
};





// ---- Models ----
export const modelsAPI = {
  getAll: (projectId?: string, framework?: string, search?: string) =>
    api.get<MLModel[]>('/models', { params: { project_id: projectId, framework, search } }),

  create: (data: { name: string; description?: string; project_id: string; framework: string; tags?: string[] }) =>
    api.post<MLModel>('/models', data),

  getById: (id: string) => api.get<MLModel>(`/models/${id}`),

  createVersion: (modelId: string, data: {
    version: string; description?: string;
    experiment_id?: string; metrics?: Record<string, any>;
    file_path?: string; tags?: string[];
  }) => api.post<ModelVersion>(`/models/${modelId}/versions`, data),

  // updateVersionStage — canonical name used in ModelDetail
  updateVersionStage: (modelId: string, versionId: string, stage: string) =>
    api.put<ModelVersion>(`/models/${modelId}/versions/${versionId}/stage`, { stage }),

  // legacy alias kept for backward compat
  updateStage: (modelId: string, versionId: string, stage: string) =>
    api.put<ModelVersion>(`/models/${modelId}/versions/${versionId}/stage`, { stage }),

  getVersions: (modelId: string) =>
    api.get<ModelVersion[]>(`/models/${modelId}/versions`),

  // Phase 5 extras
  rollback:            (modelId: string) => api.post(`/models/${modelId}/rollback`),
  registerFromExp:     (modelId: string, data: { experiment_id: string; version: string; description?: string }) =>
    api.post(`/models/${modelId}/register-from-experiment`, data),
  getActivity:         (modelId: string) => api.get<any[]>(`/models/${modelId}/activity`),
  getStats:            (modelId: string) => api.get<any>(`/models/${modelId}/stats`),
};

// ---- Deployments ----
import type { Deployment } from '../types';

export const deploymentsAPI = {
  create: (data: {
    name: string; description?: string; model_id: string; version_id: string;
    project_id: string; port?: number; replicas?: number; memory_mb?: number;
    cpu_limit?: number; env_vars?: Record<string, string>; tags?: string[];
  }) => api.post<Deployment>('/deployments', data),

  getAll: (projectId?: string, status?: string, modelId?: string) =>
    api.get<Deployment[]>('/deployments', { params: { project_id: projectId, status, model_id: modelId } }),

  getById:     (id: string) => api.get<Deployment>(`/deployments/${id}`),
  healthCheck: (id: string) => api.post(`/deployments/${id}/health-check`),
  testPredict: (id: string, body: any) => api.post(`/deployments/${id}/test-predict`, body),
  stop:        (id: string) => api.post(`/deployments/${id}/stop`),
  restart:     (id: string) => api.post(`/deployments/${id}/restart`),
  getStats:    () => api.get<any>('/deployments/stats/summary'),

  downloadService: (id: string) =>
    fetch(`/api/v1/deployments/${id}/download-service`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    }).then(r => r.text()),

  downloadDockerfile: (id: string) =>
    fetch(`/api/v1/deployments/${id}/download-dockerfile`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    }).then(r => r.text()),
};

// ---- Playground ----
export const playgroundAPI = {
  proxy: (deploymentId: string, body: any, path = '/predict', method = 'POST') =>
    api.post(`/playground/proxy/${deploymentId}`, body, { params: { path, method } }),

  getHistory:   (deploymentId?: string, limit = 50) =>
    api.get<any[]>('/playground/history', { params: { deployment_id: deploymentId, limit } }),
  clearHistory: (deploymentId?: string) =>
    api.delete('/playground/history', { params: { deployment_id: deploymentId } }),

  getCollections:   () => api.get<any[]>('/playground/collections'),
  saveCollection:   (name: string, deploymentId: string, request: any) =>
    api.post('/playground/collections', { name, deployment_id: deploymentId, request }),
  deleteCollection: (id: string) => api.delete(`/playground/collections/${id}`),

  getStats: () => api.get<any>('/playground/stats'),
};


// ---- Monitoring ----
export const monitoringAPI = {
  getOverview:       () => api.get<any>('/monitoring/overview'),
  getDeployments:    () => api.get<any[]>('/monitoring/deployments'),

  getMetrics: (depId: string, window: '1h' | '6h' | '24h' | '7d' = '1h') =>
    api.get<any>(`/monitoring/deployments/${depId}/metrics`, { params: { window } }),

  getHealthHistory: (depId: string, limit = 50) =>
    api.get<any[]>(`/monitoring/deployments/${depId}/health-history`, { params: { limit } }),

  runHealthCheck:  (depId: string) =>
    api.post<any>(`/monitoring/deployments/${depId}/health-check`),

  getAlerts:   (resolved?: boolean) =>
    api.get<any[]>('/monitoring/alerts', { params: resolved !== undefined ? { resolved } : {} }),
  resolveAlert: (id: string) => api.post(`/monitoring/alerts/${id}/resolve`),
};


// ---- Data Drift Detection ----
export const driftAPI = {
  getOverview: () => api.get<any>('/drift/overview'),
  getDeployments: () => api.get<any[]>('/drift/deployments'),
  getReport: (depId: string, pThreshold = 0.05, psiThreshold = 0.20) =>
    api.get<any>(`/drift/deployments/${depId}/report`, {
      params: { p_threshold: pThreshold, psi_threshold: psiThreshold },
    }),
  getFeatureDeepDive: (depId: string, featureName: string) =>
    api.get<any>(`/drift/deployments/${depId}/feature/${encodeURIComponent(featureName)}`),
  simulateDrift: (depId: string, payload: { drift_type: string; severity?: number; sample_count?: number }) =>
    api.post<any>(`/drift/deployments/${depId}/simulate`, payload),
  checkDrift: (depId: string) => api.post<any>(`/drift/deployments/${depId}/check`),
  getAlerts: (resolved?: boolean) =>
    api.get<any[]>('/drift/alerts', { params: resolved !== undefined ? { resolved } : {} }),
  resolveAlert: (id: string) => api.post(`/drift/alerts/${id}/resolve`),
};


// ---- Model Retraining ----
export const retrainingAPI = {
  getOverview: () => api.get<any>('/retraining/overview'),
  getJobs: () => api.get<any[]>('/retraining/jobs'),
  getJobDetail: (id: string) => api.get<any>(`/retraining/jobs/${id}`),
  createJob: (payload: {
    model_id?: string;
    deployment_id?: string;
    trigger_source?: 'manual' | 'drift_auto' | 'scheduled';
    include_live_data?: boolean;
    live_samples_count?: number;
    dataset_name?: string;
  }) => api.post<any>('/retraining/jobs', payload),

  promoteChallenger: (jobId: string) => api.post<any>(`/retraining/promote/${jobId}`),
  rollbackDeployment: (deploymentId: string) => api.post<any>(`/retraining/rollback/${deploymentId}`),

  getSchedules: () => api.get<any[]>('/retraining/schedules'),
  createSchedule: (payload: {
    name: string;
    model_id?: string;
    deployment_id?: string;
    frequency: 'daily' | 'weekly' | 'monthly';
    cron_expression?: string;
    dataset_strategy?: string;
    auto_promote?: boolean;
  }) => api.post<any>('/retraining/schedules', payload),
  updateSchedule: (id: string, payload: any) => api.put<any>(`/retraining/schedules/${id}`, payload),
  deleteSchedule: (id: string) => api.delete(`/retraining/schedules/${id}`),
  triggerScheduleNow: (id: string) => api.post<any>(`/retraining/schedules/${id}/trigger`),

  getDriftPolicy: (deploymentId: string) => api.get<any>(`/retraining/policies/${deploymentId}`),
  updateDriftPolicy: (deploymentId: string, payload: any) =>
    api.put<any>(`/retraining/policies/${deploymentId}`, payload),
};


// ---- Notifications ----
export const notificationsAPI = {
  getAll: (params?: { unread_only?: boolean; category?: string; severity?: string; limit?: number }) =>
    api.get<any[]>('/notifications', { params }),
  getUnreadCount: () => api.get<{ unread_count: number }>('/notifications/unread-count'),
  markAsRead: (id: string) => api.put(`/notifications/${id}/read`),
  markAllAsRead: () => api.put('/notifications/read-all'),
  deleteNotification: (id: string) => api.delete(`/notifications/${id}`),
  clearAll: () => api.delete('/notifications'),
  getSettings: () => api.get<any>('/notifications/settings'),
  updateSettings: (payload: any) => api.put('/notifications/settings', payload),
  triggerTest: (eventType: string) => api.post<any>('/notifications/test', { event_type: eventType }),
};


// ---- Analytics Dashboard ----
export const analyticsAPI = {
  getDashboard: () => api.get<any>('/analytics/dashboard'),
};


// ---- Upload ----
export const uploadAPI = {
  uploadModel: (file: File, modelId: string, version: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('model_id', modelId);
    formData.append('version', version);
    return api.post('/upload/model', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  uploadArtifact: (file: File, experimentId: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('experiment_id', experimentId);
    return api.post('/upload/artifact', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};

// ---- Training ----
import type { TrainingJob, FrameworkInfo, DatasetInfo, ComparisonResult } from '../types';

export const trainingAPI = {
  // Framework/dataset metadata
  getFrameworks: () => api.get<FrameworkInfo>('/training/frameworks'),
  getDatasets: () => api.get<DatasetInfo[]>('/training/datasets'),

  // Job management
  submitJob: (data: {
    experiment_id: string;
    project_id: string;
    framework: string;
    algorithm: string;
    hyperparameters?: Record<string, any>;
    dataset: { name: string; test_size: number; random_state: number };
    description?: string;
  }) => api.post<TrainingJob>('/training/jobs', data),

  listJobs: (projectId?: string, status?: string) =>
    api.get<TrainingJob[]>('/training/jobs', { params: { project_id: projectId, status } }),

  getJob: (jobId: string) => api.get<TrainingJob>(`/training/jobs/${jobId}`),

  cancelJob: (jobId: string) => api.delete(`/training/jobs/${jobId}`),

  // Experiment comparison
  compareExperiments: (experimentIds: string[]) =>
    api.post<ComparisonResult>('/training/compare', { experiment_ids: experimentIds }),
};

export default api;
