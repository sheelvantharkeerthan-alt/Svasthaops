import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, FolderKanban, FlaskConical, Box, Trash2 } from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import EmptyState from '../components/common/EmptyState';
import { projectsAPI } from '../services/api';
import type { Project } from '../types';
import toast from 'react-hot-toast';

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { loadProjects(); }, []);

  const loadProjects = async () => {
    try {
      const { data } = await projectsAPI.getAll();
      setProjects(data);
    } catch (err) {
      toast.error('Failed to load projects');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Project name is required');
    setCreating(true);
    try {
      await projectsAPI.create({ name: name.trim(), description: description.trim() });
      toast.success('Project created!');
      setShowCreate(false);
      setName('');
      setDescription('');
      loadProjects();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Delete this project and all its data?')) return;
    try {
      await projectsAPI.delete(id);
      toast.success('Project deleted');
      loadProjects();
    } catch {
      toast.error('Failed to delete project');
    }
  };

  const formatDate = (d?: string) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

  if (loading) {
    return (
      <div>
        <Header title="Projects" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Projects" subtitle="Manage your ML project workspaces" />

      <div className="p-8 animate-fade-in">
        {/* Header actions */}
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-white/80">{projects.length} Project{projects.length !== 1 ? 's' : ''}</h2>
          <button onClick={() => setShowCreate(true)} className="btn-gradient text-sm">
            <Plus size={16} /> New Project
          </button>
        </div>

        {/* Project grid */}
        {projects.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="No projects yet"
            description="Create your first project to start tracking experiments and models"
            action={<button onClick={() => setShowCreate(true)} className="btn-gradient text-sm"><Plus size={16} /> Create Project</button>}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {projects.map((project, i) => (
              <div
                key={project.id}
                onClick={() => navigate(`/projects/${project.id}`)}
                className="glass-card p-6 cursor-pointer group"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="p-2.5 rounded-xl bg-blue-500/10">
                    <FolderKanban size={20} className="text-blue-400" />
                  </div>
                  <button
                    onClick={(e) => handleDelete(e, project.id)}
                    className="p-1.5 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-red-500/10 text-white/30 hover:text-red-400 transition-all"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <h3 className="text-base font-semibold text-white/90 mb-1">{project.name}</h3>
                <p className="text-sm text-white/30 line-clamp-2 mb-5">{project.description || 'No description'}</p>

                <div className="flex items-center gap-4 text-xs text-white/30">
                  <span className="flex items-center gap-1.5">
                    <FlaskConical size={12} className="text-purple-400/50" />
                    {project.experiment_count} experiments
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Box size={12} className="text-emerald-400/50" />
                    {project.model_count} models
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-white/[0.04] text-xs text-white/20">
                  Created {formatDate(project.created_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Create Project">
        <form onSubmit={handleCreate} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-white/50 mb-2">Project Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My ML Project" className="glass-input" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/50 mb-2">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your project..." className="glass-input min-h-[100px] resize-none" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost text-sm">Cancel</button>
            <button type="submit" disabled={creating} className="btn-gradient text-sm">
              {creating ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
