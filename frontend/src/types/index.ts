// ============================================
// MLOps Platform - TypeScript Type Definitions
// ============================================

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  created_at?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  owner_name: string;
  created_at?: string;
  updated_at?: string;
  experiment_count: number;
  model_count: number;
}

export interface Experiment {
  id: string;
  name: string;
  description: string;
  project_id: string;
  status: 'created' | 'running' | 'completed' | 'failed';
  params: Record<string, any>;
  metrics: Record<string, number>;
  tags: string[];
  created_at?: string;
  updated_at?: string;
  duration?: number;
}

export interface MetricRecord {
  key: string;
  value: number;
  step?: number;
  timestamp?: string;
}

export interface MLModel {
  id: string;
  name: string;
  description: string;
  framework: string;
  project_id: string;
  created_at?: string;
  latest_version?: string;
  version_count: number;
  versions?: ModelVersion[];
  production_version?: string;
  staging_version?: string;
  tags?: string[];
}

export interface ModelVersion {
  id: string;
  model_id: string;
  version: string;
  description: string;
  stage: 'none' | 'staging' | 'production' | 'archived';
  metrics: Record<string, any>;
  experiment_id?: string;
  file_path?: string;
  file_size?: number;
  created_at?: string;
  tags?: string[];
  run_id?: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface RegisterResponse {
  id: string;
  email: string;
  full_name: string;
  role: string;
  created_at?: string;
  access_token: string;
  token_type: string;
}

// ---- Phase 2: Training ----

export interface DatasetConfig {
  name: string;
  test_size: number;
  random_state: number;
}

export interface TrainingJob {
  id: string;
  experiment_id: string;
  project_id: string;
  task_id?: string;
  framework: string;
  algorithm: string;
  hyperparameters: Record<string, any>;
  dataset: DatasetConfig;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  description: string;
  progress: number;
  current_epoch?: number;
  total_epochs?: number;
  logs: Array<{ timestamp: string; level: string; message: string }>;
  metrics: Record<string, any>;
  error_message?: string;
  model_path?: string;
  started_at?: string;
  completed_at?: string;
  created_at?: string;
  duration?: number;
}

export interface FrameworkInfo {
  [framework: string]: {
    algorithms: string[];
    default_hyperparameters: Record<string, Record<string, any>>;
  };
}

export interface DatasetInfo {
  name: string;
  description: string;
  task: 'classification' | 'regression';
}

export interface ComparisonExperiment {
  id: string;
  name: string;
  status: string;
  params: Record<string, any>;
  metrics: Record<string, number>;
  metric_history: Record<string, Array<{ step?: number; value: number; timestamp?: string }>>;
  tags: string[];
  duration?: number;
  created_at?: string;
}

export interface ComparisonResult {
  experiments: ComparisonExperiment[];
  metric_keys: string[];
  param_keys: string[];
}

// ── Phase 6: Deployments ──────────────────────────────────────────────────

export type DeploymentStatus =
  | 'pending' | 'packaging' | 'building' | 'deploying'
  | 'running' | 'unhealthy' | 'stopping' | 'stopped' | 'failed';

export interface Deployment {
  id:               string;
  name:             string;
  description:      string;
  model_id:         string;
  model_name?:      string;
  version_id:       string;
  version_tag?:     string;
  project_id:       string;
  status:           DeploymentStatus;
  endpoint_url?:    string;
  predict_url?:     string;
  health_url?:      string;
  port:             number;
  replicas:         number;
  memory_mb:        number;
  cpu_limit:        number;
  framework?:       string;
  algorithm?:       string;
  env_vars:         Record<string, string>;
  tags:             string[];
  logs:             string[];
  metrics:          Record<string, any>;
  health_status?:   string;
  last_health_check?: string;
  request_count:    number;
  error_rate:       number;
  avg_latency_ms:   number;
  created_at?:      string;
  deployed_at?:     string;
  stopped_at?:      string;
  task_id?:         string;
  dockerfile_path?: string;
  service_path?:    string;
}
