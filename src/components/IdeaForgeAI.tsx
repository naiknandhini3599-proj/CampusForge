import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Copy,
  Download,
  FolderPlus,
  Lightbulb,
  Loader2,
  RefreshCw,
  Rocket,
  Trash2,
  Users,
} from 'lucide-react';
import type { AiProjectPlan, AppRoute, SavedIdeaItem } from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';

const CATEGORIES = [
  'Artificial Intelligence',
  'Web Development',
  'Mobile Applications',
  'Healthcare',
  'Education',
  'Agriculture',
  'Environment',
  'FinTech',
  'Robotics & IoT',
  'CivicTech',
  'Social Impact',
  'Business',
];

const PROJECT_TYPES = [
  'Web App',
  'Mobile App',
  'AI Assistant / Tool',
  'Hardware / IoT',
  'Campus Utility',
  'Research Prototype',
];
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];
const DURATIONS = ['1 Week', '1 Month', '3 Months', '6 Months'];

export function IdeaForgeAI({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { toast, confirm } = useAuth();
  const { isDemoMode } = useDemo();

  const [idea, setIdea] = useState('');
  const [category, setCategory] = useState('Artificial Intelligence');
  const [projectType, setProjectType] = useState('Web App');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [duration, setDuration] = useState('1 Month');
  const [preferredTech, setPreferredTech] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [plan, setPlan] = useState<AiProjectPlan | null>(null);
  const [activeIdeaId, setActiveIdeaId] = useState<number | null>(null);
  const [savedProjectId, setSavedProjectId] = useState<number | null>(null);
  const [savedIdeas, setSavedIdeas] = useState<SavedIdeaItem[]>([]);

  const loadSavedIdeas = useCallback(async () => {
    if (isDemoMode) return;
    try {
      const res = await authFetch('/api/ideas');
      if (res.ok) {
        const d = await res.json();
        setSavedIdeas(d.ideas || []);
      }
    } catch {
      // Ignore silent load error
    }
  }, [isDemoMode]);

  useEffect(() => {
    loadSavedIdeas();
  }, [loadSavedIdeas]);

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    if (idea.trim().length < 5) {
      setErrorMsg('Please describe your project idea (at least 5 characters) before generating.');
      return;
    }
    if (isDemoMode) {
      toast('IdeaForge AI calls server-side Gemini API for signed-in Live Mode accounts.', 'info');
      return;
    }

    setGenerating(true);
    setSavedProjectId(null);
    setActiveIdeaId(null);
    try {
      const res = await authFetch('/api/ai/generate-project', {
        method: 'POST',
        body: JSON.stringify({
          idea: idea.trim(),
          category,
          projectType,
          difficulty,
          duration,
          preferredTech: preferredTech.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate project blueprint.');
      }
      setPlan(data.plan);
      if (data.savedIdea?.id) setActiveIdeaId(data.savedIdea.id);
      toast('Project blueprint generated and saved to your Idea Library!', 'success');
      await loadSavedIdeas();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach IdeaForge AI.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const savePlanToDatabase = async (): Promise<number | null> => {
    if (!plan) return null;
    if (isDemoMode) {
      toast('Demo Mode is read-only. Switch to Live Mode to save real projects.', 'info');
      return null;
    }
    if (savedProjectId) return savedProjectId;

    setSaving(true);
    try {
      const res = await authFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          ideaId: activeIdeaId,
          title: plan.projectTitle,
          overview: plan.projectOverview,
          problemStatement: plan.problemStatement,
          proposedSolution: plan.proposedSolution,
          targetAudience: plan.targetAudience,
          mainFeatures: plan.mainFeatures,
          uniqueSellingPoints: plan.uniqueSellingPoints,
          techStack: plan.recommendedTechStack,
          requiredSkills: plan.requiredSkills,
          roadmap: plan.developmentRoadmap,
          moduleBreakdown: plan.moduleBreakdown,
          databaseStructure: plan.suggestedDatabaseStructure,
          possibleChallenges: plan.possibleChallenges,
          futureEnhancements: plan.futureEnhancements,
          category,
          difficulty,
          duration,
          status: 'Ideation',
          isAiGenerated: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save project.');
      setSavedProjectId(data.project.id);
      toast('Converted idea into an active project in My Projects!', 'success');
      await loadSavedIdeas();
      return data.project.id;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save project', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedIdea = async (id: number) => {
    const ok = await confirm({
      title: 'Delete Saved Idea?',
      message: 'Remove this blueprint from your IdeaForge library?',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    const res = await authFetch(`/api/ideas/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Saved idea deleted.', 'info');
      if (activeIdeaId === id) {
        setPlan(null);
        setActiveIdeaId(null);
      }
      await loadSavedIdeas();
    }
  };

  const formatPlanAsMarkdown = (p: AiProjectPlan) =>
    [
      `# ${p.projectTitle}`,
      `Category: ${category} | Type: ${projectType} | Difficulty: ${difficulty} | Duration: ${duration}`,
      '',
      `## Project Overview`,
      p.projectOverview,
      '',
      `## Problem Statement`,
      p.problemStatement,
      '',
      `## Proposed Solution`,
      p.proposedSolution,
      '',
      `## Target Audience`,
      p.targetAudience,
      '',
      `## Main Features`,
      ...p.mainFeatures.map((f) => `- ${f}`),
      '',
      `## Recommended Technology Stack`,
      p.recommendedTechStack.join(', '),
      '',
      `## Development Roadmap`,
      ...p.developmentRoadmap.map((r) => `### ${r.phase} (${r.duration})\n${r.deliverables.map((d) => `- ${d}`).join('\n')}`),
    ].join('\n');

  const handleCopyPlan = async () => {
    if (!plan) return;
    try {
      await navigator.clipboard.writeText(formatPlanAsMarkdown(plan));
      toast('Full project blueprint copied to clipboard.', 'success');
    } catch {
      toast('Clipboard unavailable.', 'error');
    }
  };

  const handleDownloadPlan = () => {
    if (!plan) return;
    const blob = new Blob([formatPlanAsMarkdown(plan)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-blueprint.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Downloaded project blueprint (.md).', 'success');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">IdeaForge AI Workspace</p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
          Turn Raw Thoughts Into Structured Engineering Blueprints
        </h1>
        <p className="text-sm text-[#CBBCE3] mt-1">
          Generate a complete 14-section technical plan, save it to your idea library, and convert it into a live team project.
        </p>
      </div>

      {/* Input Form */}
      <form onSubmit={handleGenerate} className="rounded-2xl aurora-glass p-6 space-y-5">
        <div>
          <label htmlFor="idea-input" className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
            Describe your project idea
          </label>
          <textarea
            id="idea-input"
            rows={3}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="Example: A campus energy & lab equipment booking platform that predicts peak demand and helps student teams reserve makerspace tools..."
            className="w-full px-4 py-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF] leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div>
            <label htmlFor="category-select" className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
              Domain
            </label>
            <select
              id="category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-medium text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="type-select" className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
              Project Type
            </label>
            <select
              id="type-select"
              value={projectType}
              onChange={(e) => setProjectType(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-medium text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
            >
              {PROJECT_TYPES.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="difficulty-select" className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
              Difficulty
            </label>
            <select
              id="difficulty-select"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-medium text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="duration-select" className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
              Timeline
            </label>
            <select
              id="duration-select"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-medium text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
            >
              {DURATIONS.map((dur) => (
                <option key={dur} value={dur}>
                  {dur}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tech-input" className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
              Preferred Stack (optional)
            </label>
            <input
              id="tech-input"
              type="text"
              value={preferredTech}
              onChange={(e) => setPreferredTech(e.target.value)}
              placeholder="React, Postgres, Python"
              className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-[#FF7867]/15 border border-[#FF7867]/40 p-4 flex items-start gap-3 text-xs sm:text-sm text-[#FFB4A9]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF7867]" />
            <div>
              <p className="font-semibold text-[#F8F3FF]">Unable to generate project blueprint</p>
              <p className="mt-0.5">{errorMsg}</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#CBBCE3]">
            Server-side Gemini API · Automatically persists generated ideas to your Idea Library
          </p>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 disabled:opacity-60 text-[#21152F] text-sm font-semibold transition-all whitespace-nowrap min-h-[44px]"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
            <span>{generating ? 'Architecting Blueprint...' : 'Generate Project Blueprint'}</span>
          </button>
        </div>
      </form>

      {/* Saved Ideas Library */}
      {savedIdeas.length > 0 && (
        <div className="rounded-2xl aurora-glass p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="w-4 h-4 text-[#FFB477]" />
            <h2 className="text-sm font-bold text-[#F8F3FF]">Saved Idea Library ({savedIdeas.length})</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {savedIdeas.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2 transition-colors ${
                  activeIdeaId === item.id
                    ? 'border-[#B69CFF]/60 bg-[#49264D]/55'
                    : 'border-[#B69CFF]/20 bg-[#21152F]/60 hover:border-[#B69CFF]/40'
                }`}
              >
                <div>
                  <div className="text-[11px] font-semibold text-[#FFB477]">
                    {item.category} · {item.difficulty}
                  </div>
                  <h3 className="text-sm font-bold text-[#F8F3FF] mt-0.5 line-clamp-1">
                    {item.planJson?.projectTitle || item.promptInput}
                  </h3>
                  <p className="text-xs text-[#CBBCE3] mt-1 line-clamp-2">{item.promptInput}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#B69CFF]/15">
                  <button
                    type="button"
                    onClick={() => {
                      setPlan(item.planJson);
                      setActiveIdeaId(item.id);
                      setSavedProjectId(item.convertedProjectId);
                      setCategory(item.category);
                      setDifficulty(item.difficulty);
                      setDuration(item.duration);
                    }}
                    className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                  >
                    Load Blueprint
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSavedIdea(item.id)}
                    aria-label="Delete saved idea"
                    className="p-1.5 text-[#FF7867] hover:bg-[#FF7867]/15 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Structured AI Output */}
      {!generating && plan && (
        <div className="space-y-5">
          <div className="rounded-2xl aurora-glass-elevated p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#FFB477] font-semibold">
                {category} · {projectType} · {difficulty} · {duration}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#F8F3FF] mt-0.5">{plan.projectTitle}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleGenerate()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs font-semibold text-[#F8F3FF]"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#B69CFF]" /> Regenerate
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={savePlanToDatabase}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs font-semibold text-[#F8F3FF]"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#FFB477]" />
                {savedProjectId ? 'Converted to Project' : 'Convert to Project'}
              </button>
              <button
                type="button"
                onClick={handleCopyPlan}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs font-semibold text-[#F8F3FF]"
              >
                <Copy className="w-3.5 h-3.5 text-[#B69CFF]" /> Copy
              </button>
              <button
                type="button"
                onClick={handleDownloadPlan}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs font-semibold text-[#F8F3FF]"
              >
                <Download className="w-3.5 h-3.5 text-[#B69CFF]" /> Export .MD
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const id = await savePlanToDatabase();
                  if (id) navigate('/projects');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold hover:brightness-105"
              >
                <Rocket className="w-3.5 h-3.5" /> Start Building
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const id = await savePlanToDatabase();
                  if (id) navigate('/teamup');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold hover:brightness-105"
              >
                <Users className="w-3.5 h-3.5" /> Find Teammates
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl aurora-glass p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#F8F3FF]">Project Overview</h3>
                <p className="text-sm text-[#CBBCE3] mt-1 leading-relaxed">{plan.projectOverview}</p>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Problem Statement</h3>
                <p className="text-sm text-[#CBBCE3] mt-1 leading-relaxed">{plan.problemStatement}</p>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Proposed Solution</h3>
                <p className="text-sm text-[#CBBCE3] mt-1 leading-relaxed">{plan.proposedSolution}</p>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Target Audience</h3>
                <p className="text-sm text-[#CBBCE3] mt-1 leading-relaxed">{plan.targetAudience}</p>
              </div>
            </div>

            <div className="rounded-2xl aurora-glass p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#F8F3FF]">Main Features</h3>
                <ul className="mt-2 space-y-1.5 text-sm text-[#CBBCE3]">
                  {plan.mainFeatures.map((feat) => (
                    <li key={feat}>· {feat}</li>
                  ))}
                </ul>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Unique Selling Points</h3>
                <ul className="mt-2 space-y-1.5 text-sm text-[#CBBCE3]">
                  {plan.uniqueSellingPoints.map((usp) => (
                    <li key={usp}>· {usp}</li>
                  ))}
                </ul>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Recommended Technology Stack</h3>
                <p className="text-sm text-[#B69CFF] font-semibold mt-1">{plan.recommendedTechStack.join(' · ')}</p>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Required Skills</h3>
                <p className="text-sm text-[#CBBCE3] mt-1">{plan.requiredSkills.join(' · ')}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl aurora-glass p-6">
              <h3 className="text-sm font-bold text-[#F8F3FF] mb-3">Development Roadmap</h3>
              <div className="space-y-4">
                {plan.developmentRoadmap.map((phase) => (
                  <div key={phase.phase} className="pb-3 border-b border-[#B69CFF]/15 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#F8F3FF]">{phase.phase}</span>
                      <span className="font-mono text-[#FFB477]">{phase.duration}</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs text-[#CBBCE3]">
                      {phase.deliverables.map((d) => (
                        <li key={d}>· {d}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl aurora-glass p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#F8F3FF] mb-2">Module Breakdown</h3>
                <div className="space-y-2.5">
                  {plan.moduleBreakdown.map((mod) => (
                    <div key={mod.moduleName}>
                      <p className="text-xs font-semibold text-[#F8F3FF]">{mod.moduleName}</p>
                      <p className="text-xs text-[#CBBCE3]">{mod.description}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pt-4 border-t border-[#B69CFF]/15">
                <h3 className="text-sm font-bold text-[#F8F3FF] mb-2">Suggested Database Structure</h3>
                <div className="space-y-2">
                  {plan.suggestedDatabaseStructure.map((tbl) => (
                    <div key={tbl.tableName} className="text-xs">
                      <span className="font-mono font-semibold text-[#B69CFF]">{tbl.tableName}</span>
                      <span className="text-[#CBBCE3]"> — {tbl.purpose}</span>
                      <div className="font-mono text-[11px] text-[#9D8CB8] mt-0.5">
                        Columns: {tbl.keyColumns.join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
