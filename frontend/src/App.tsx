import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Layout from './components/layout/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import Experiments from './pages/Experiments';
import ExperimentDetail from './pages/ExperimentDetail';
import ModelRegistry from './pages/ModelRegistry';
import ModelDetail from './pages/ModelDetail';
import Training from './pages/Training';
import TrainingJobDetail from './pages/TrainingJobDetail';
import ExperimentComparison from './pages/ExperimentComparison';
import WorkspaceHub from './pages/WorkspaceHub';
import WorkspaceSession from './pages/WorkspaceSession';
import ExperimentHistory from './pages/ExperimentHistory';
import Deployments from './pages/Deployments';
import DeploymentDetail from './pages/DeploymentDetail';
import Playground from './pages/Playground';
import Monitoring from './pages/Monitoring';
import DriftDetection from './pages/DriftDetection';
import Retraining from './pages/Retraining';
import Notifications from './pages/Notifications';
import { useAuthStore } from './store/authStore';

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? <Navigate to="/" replace /> : <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: '#1a1f3e',
            color: '#e2e8f0',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            fontSize: '14px',
          },
          success: {
            iconTheme: { primary: '#10b981', secondary: '#fff' },
          },
          error: {
            iconTheme: { primary: '#ef4444', secondary: '#fff' },
          },
        }}
      />
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />

        {/* Protected routes */}
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<Projects />} />
          <Route path="/experiments" element={<Experiments />} />
          <Route path="/experiments/:id" element={<ExperimentDetail />} />
          <Route path="/models" element={<ModelRegistry />} />
          <Route path="/models/:id" element={<ModelDetail />} />
          <Route path="/training" element={<Training />} />
          <Route path="/training/:id" element={<TrainingJobDetail />} />
          <Route path="/compare" element={<ExperimentComparison />} />
          <Route path="/experiments/compare" element={<ExperimentComparison />} />
          <Route path="/workspace" element={<WorkspaceHub />} />

          <Route path="/workspace/new" element={<WorkspaceSession />} />
          <Route path="/experiments/history" element={<ExperimentHistory />} />
          <Route path="/deployments" element={<Deployments />} />
          <Route path="/deployments/:id" element={<DeploymentDetail />} />
          <Route path="/playground" element={<Playground />} />
          <Route path="/monitoring" element={<Monitoring />} />
          <Route path="/drift" element={<DriftDetection />} />
          <Route path="/retraining" element={<Retraining />} />
          <Route path="/notifications" element={<Notifications />} />
        </Route>

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
