// Workspace API client — wraps /api/v1/workspace/*
import api from './api';

export interface ParamSchema {
  key: string;
  label: string;
  type: 'int' | 'float' | 'select' | 'bool';
  default: any;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

export interface AlgorithmSchema {
  id: string;
  label: string;
  description: string;
  complexity: 'low' | 'medium' | 'high';
  params: ParamSchema[];
}

export interface FrameworkSchema {
  algorithms: AlgorithmSchema[];
}

export interface TaskConfig {
  label: string;
  description: string;
  icon: string;
  datasets: string[];
  frameworks: Record<string, FrameworkSchema>;
}

export interface TasksConfig {
  classification: TaskConfig;
  regression: TaskConfig;
  clustering: TaskConfig;
}

export interface WorkspaceSession {
  id: string;
  experiment_id: string;
  framework: string;
  algorithm: string;
  dataset: { name: string; test_size: number };
  hyperparameters: Record<string, any>;
  task_type: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  current_epoch?: number;
  total_epochs?: number;
  logs: Array<{ timestamp: string; level: string; message: string }>;
  metrics: Record<string, any>;
  metric_history: Record<string, Array<{ step?: number; value: number }>>;
  error_message?: string;
  model_path?: string;
  started_at?: string;
  completed_at?: string;
  created_at?: string;
  duration?: number;
}

export const workspaceAPI = {
  getTasks: () => api.get<TasksConfig>('/workspace/tasks'),

  createSession: (data: {
    name: string;
    description?: string;
    project_id: string;
    task: string;
    framework: string;
    algorithm: string;
    dataset_name: string;
    test_size: number;
    hyperparameters: Record<string, any>;
  }) => api.post<{ session_id: string; experiment_id: string; job_id: string; task_id: string; status: string }>(
    '/workspace/sessions', data
  ),

  getSession: (jobId: string) => api.get<WorkspaceSession>(`/workspace/sessions/${jobId}`),
};
