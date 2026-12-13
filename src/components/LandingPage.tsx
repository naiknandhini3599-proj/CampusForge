import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  Compass,
  HandHeart,
  Lightbulb,
  Menu,
  Rocket,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute, CampusEvent, CollegeItem, ProjectItem } from '../types';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_COLLEGES, DEMO_EVENTS, DEMO_SHOWCASE_PROJECTS } from '../data/demoSampleData';
import { getDefaultRouteForRole } from '../lib/roleRouting';
import { CertificateVerifyView } from './CertificateVerifyView';
import { CampusForgeLogo } from './CampusForgeLogo';

interface LandingPageProps {
  navigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

interface LandingStats {
  verifiedCollegesCount: number;
  eventsCount: number;
  studentsCount: number;
  showcaseProjectsCount: number;
  certificatesIssuedCount: number;
  clubsCount: number;
}

export function LandingPage({ navigate, onOpenAuth }: LandingPageProps) {
  const { firebaseUser, profile, authorizedRoles } = useAuth();
  const { isDemoMode, demoRole, setIsDemoMode } = useDemo();
  const workspaceRoute = getDefaultRouteForRole(isDemoMode ? demoRole : profile?.role || 'student');
  const collegeOnboardingTarget: AppRoute =
    profile?.role === 'college_admin' || authorizedRoles.includes('college_admin')
      ? '/college-admin/verification'
      : '/student/profile';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [stats, setStats] = useState<LandingStats>({
    verifiedCollegesCount: 0,
    eventsCount: 0,
    studentsCount: 0,
    showcaseProjectsCount: 0,
    certificatesIssuedCount: 0,
    clubsCount: 0,
  });
  const [previewEvents, setPreviewEvents] = useState<CampusEvent[]>([]);
  const [previewColleges, setPreviewColleges] = useState<CollegeItem[]>([]);
  const [previewProjects, setPreviewProjects] = useState<ProjectItem[]>([]);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | 'contact' | null>(null);

  useEffect(() => {
    fetch('/api/public/landing-stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setStats(d);
      })
      .catch(() => {});

    fetch('/api/events')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.events) setPreviewEvents(d.events.slice(0, 3));
      })
      .catch(() => {});

    fetch('/api/colleges')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.colleges) setPreviewColleges(d.colleges.slice(0, 4));
      })
      .catch(() => {});

    fetch('/api/showcase')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.projects) setPreviewProjects(d.projects.slice(0, 3));
      })
      .catch(() => {});
  }, []);

  const displayedColleges = isDemoMode ? DEMO_COLLEGES : previewColleges;
  const displayedEvents = isDemoMode ? DEMO_EVENTS : previewEvents;
  const displayedProjects = isDemoMode ? DEMO_SHOWCASE_PROJECTS : previewProjects;
  const displayedStats = isDemoMode
    ? {
        verifiedCollegesCount: DEMO_COLLEGES.length,
        eventsCount: DEMO_EVENTS.length,
        studentsCount: 697,
        showcaseProjectsCount: DEMO_SHOWCASE_PROJECTS.length,
        certificatesIssuedCount: 1,
        clubsCount: 1,
      }
    : stats;

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div id="home" className="min-h-screen bg-transparent text-[#F8F3FF]">
      {isDemoMode && (
        <div className="bg-[#49264D]/85 backdrop-blur-md border-b border-[#FFB477]/30 px-4 py-2 text-center text-xs font-semibold text-[#FFB477] flex flex-wrap items-center justify-center gap-3">
          <span>
            <strong className="px-1.5 py-0.5 rounded bg-[#FFB477] text-[#21152F] mr-1.5">DEMO</strong>
            Previewing isolated sample data. Live database remains strictly real-data only.
          </span>
          <button
            type="button"
            onClick={() => navigate(workspaceRoute)}
            className="underline font-bold text-[#F8F3FF] hover:text-[#B69CFF]"
          >
            Enter Demo Workspace
          </button>
          <button
            type="button"
            onClick={() => setIsDemoMode(false)}
            className="underline text-[#FF7867] hover:text-[#FFB477]"
          >
            Switch to Live Mode
          </button>
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#21152F]/80 backdrop-blur-xl border-b border-[#B69CFF]/15">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('home');
            }}
            className="flex items-center whitespace-nowrap shrink-0"
          >
            <CampusForgeLogo size="sm" showTagline={false} />
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#CBBCE3]">
            {[
              ['explore', 'Explore'],
              ['colleges', 'Colleges'],
              ['features', 'Features'],
              ['verify-section', 'Verify'],
              ['about', 'About'],
            ].map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(id);
                }}
                className="hover:text-[#F8F3FF] transition-colors whitespace-nowrap shrink-0"
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDemoMode(!isDemoMode)}
              className={`hidden sm:inline-flex px-3 py-2 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap min-h-[40px] items-center ${
                isDemoMode
                  ? 'bg-[#FFB477]/15 border-[#FFB477]/45 text-[#FFB477]'
                  : 'bg-[#302044]/75 border-[#B69CFF]/25 text-[#CBBCE3] hover:text-[#F8F3FF] hover:border-[#B69CFF]/45'
              }`}
            >
              {isDemoMode ? 'DEMO Active' : 'Demo Mode'}
            </button>

            {firebaseUser ? (
              <button
                type="button"
                onClick={() => navigate(workspaceRoute)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#21152F] bg-gradient-to-r from-[#B69CFF] to-[#FFB477] hover:brightness-105 rounded-xl transition-all whitespace-nowrap min-h-[40px] shadow-[0_8px_24px_rgba(182,156,255,0.25)]"
              >
                Open Workspace
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="hidden sm:inline-flex px-3.5 py-2 text-sm font-medium text-[#CBBCE3] hover:text-[#F8F3FF] transition-colors whitespace-nowrap min-h-[40px] items-center"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#21152F] bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 rounded-xl transition-all whitespace-nowrap min-h-[40px] shadow-[0_8px_24px_rgba(255,120,103,0.28)]"
                >
                  Get Started
                </button>
              </>
            )}

            <button
              type="button"
              aria-label="Toggle menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-xl border border-[#B69CFF]/25 bg-[#302044]/75 text-[#F8F3FF] min-w-[44px] min-h-[44px] flex items-center justify-center"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#B69CFF]/15 bg-[#21152F]/95 backdrop-blur-xl px-4 py-4 space-y-2">
            {[
              ['explore', 'Explore'],
              ['colleges', 'Verified Colleges'],
              ['features', 'Features'],
              ['verify-section', 'Verify Certificate'],
              ['about', 'About'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => scrollToSection(id)}
                className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-[#F8F3FF] hover:bg-[#302044] min-h-[44px]"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setIsDemoMode(!isDemoMode);
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold text-[#FFB477] bg-[#49264D]/60 border border-[#FFB477]/25 min-h-[44px]"
            >
              {isDemoMode ? 'Exit Demo Mode' : 'Try Interactive Demo Mode'}
            </button>
            {!firebaseUser && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('login');
                }}
                className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold text-[#B69CFF] hover:bg-[#302044] min-h-[44px]"
              >
                Sign In
              </button>
            )}
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#B69CFF]/15">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-xs sm:text-sm font-semibold tracking-[0.12em] uppercase text-[#FFB477] mb-3">
                Multi-College Innovation & Operations Ecosystem
              </p>
              <h1
                className="font-bold tracking-tight text-[#F8F3FF] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Your Campus. Your Ideas.{' '}
                <span className="bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] bg-clip-text text-transparent">
                  Your Innovation.
                </span>
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#CBBCE3] leading-relaxed max-w-xl">
                Connect verified colleges, host online and offline events with QR attendance, coordinate student volunteers, issue verifiable PDF certificates, and build real projects with IdeaForge AI.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => scrollToSection('explore')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-sm font-semibold transition-all whitespace-nowrap min-h-[44px] shadow-[0_10px_28px_rgba(255,120,103,0.28)]"
                >
                  <span>Explore CampusForge</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (firebaseUser) navigate(collegeOnboardingTarget);
                      else onOpenAuth('signup');
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl aurora-glass hover:border-[#B69CFF]/45 text-[#F8F3FF] text-sm font-semibold transition-all whitespace-nowrap min-h-[44px]"
                  >
                    <Building2 className="w-4 h-4 text-[#B69CFF]" />
                    <span>Onboard Your College</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsDemoMode(true);
                      navigate(getDefaultRouteForRole(demoRole));
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#49264D]/65 border border-[#FFB477]/35 text-[#FFB477] text-sm font-semibold hover:bg-[#49264D] transition-colors whitespace-nowrap min-h-[44px]"
                  >
                    <span>Launch Demo Tour</span>
                  </button>
              </div>

              {/* Strictly Real Live Platform Stats (or Demo stats when Demo Mode is explicitly toggled) */}
              <div className="mt-10 pt-6 border-t border-[#B69CFF]/15 grid grid-cols-3 gap-6 max-w-lg">
                <div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#B69CFF]">
                    {displayedStats.verifiedCollegesCount}
                  </div>
                  <div className="text-xs text-[#CBBCE3] mt-0.5">Verified Colleges</div>
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#FF7867]">
                    {displayedStats.eventsCount}
                  </div>
                  <div className="text-xs text-[#CBBCE3] mt-0.5">Active Events</div>
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#FFB477]">
                    {displayedStats.certificatesIssuedCount}
                  </div>
                  <div className="text-xs text-[#CBBCE3] mt-0.5">Verified Certificates</div>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="lg:col-span-6 flex flex-col gap-4"
            >
              <div className="relative rounded-2xl overflow-hidden aurora-glass-elevated aspect-[16/9] lg:flex-1">
                <img
                  src="/src/assets/images/hero_campus_innovation_1797143775478.jpg"
                  alt="Students collaborating on engineering prototypes inside a modern university innovation hub"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#21152F] via-[#21152F]/45 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-[#F8F3FF] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#FFB477]">CampusConnect · IdeaForge AI · Operations</p>
                    <p className="text-base sm:text-lg font-semibold mt-0.5">
                      Verified institutions, QR check-in, and cryptographic PDF credentials
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => (firebaseUser ? navigate(workspaceRoute) : onOpenAuth('signup'))}
                    className="self-start sm:self-auto px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold hover:brightness-105 transition-all whitespace-nowrap min-h-[40px]"
                  >
                    Open Workspace
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl aurora-glass p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#B69CFF]/15 border border-[#B69CFF]/25 text-[#B69CFF] flex items-center justify-center shrink-0">
                    <Lightbulb className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#F8F3FF]">IdeaForge AI Architect</h3>
                    <p className="text-xs text-[#CBBCE3] mt-1 leading-relaxed">
                      Turn raw ideas into saved 14-part technical blueprints, schemas, and project boards.
                    </p>
                  </div>
                </div>
                <div className="rounded-2xl aurora-glass p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#FF7867]/15 border border-[#FF7867]/25 text-[#FF7867] flex items-center justify-center shrink-0">
                    <Award className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#F8F3FF]">QR Certificates & Volunteers</h3>
                    <p className="text-xs text-[#CBBCE3] mt-1 leading-relaxed">
                      Attendance-gated PDF issuance with instant public code verification on /verify.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Verified Colleges Directory */}
      <section id="colleges" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 border-b border-[#B69CFF]/15">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB477]">Multi-College Network</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
              Verified Partner Colleges
            </h2>
          </div>
          <button
            type="button"
            onClick={() => (firebaseUser ? navigate(collegeOnboardingTarget) : onOpenAuth('signup'))}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#B69CFF] hover:text-[#F8F3FF] transition-colors"
          >
            <span>Register Your Institution</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {displayedColleges.length === 0 ? (
          <div className="rounded-2xl aurora-glass p-8 text-center">
            <Building2 className="w-8 h-8 text-[#B69CFF]/60 mx-auto" />
            <h3 className="mt-3 text-base font-bold text-[#F8F3FF]">No verified colleges onboarded yet</h3>
            <p className="mt-1 text-sm text-[#CBBCE3] max-w-lg mx-auto">
              CampusForge strictly displays only verified institutions. Register your college and submit verification documents to become the first verified campus, or toggle Demo Mode to preview sample institutions.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {displayedColleges.map((col) => (
              <div key={col.id} className="rounded-2xl aurora-glass p-5 space-y-2 hover:border-[#B69CFF]/40 transition-colors">
                <div className="flex items-center justify-between text-xs text-emerald-300 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> Verified
                  </span>
                  <span className="font-mono text-[#CBBCE3]">{col.shortCode || 'EDU'}</span>
                </div>
                <h3 className="text-base font-bold text-[#F8F3FF]">{col.name}</h3>
                <p className="text-xs text-[#CBBCE3]">
                  {col.city}
                  {col.state ? `, ${col.state}` : ''}
                </p>
                <div className="pt-2 border-t border-[#B69CFF]/15 text-xs text-[#CBBCE3] tabular-nums">
                  {col.eventsCount ?? 0} events · {col.clubsCount ?? 0} clubs · {col.memberCount ?? 0} members
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Explore Live Preview Section */}
      <section id="explore" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16 border-b border-[#B69CFF]/15">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FF7867]">Live Campus Feed</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
              Explore Events & Student Innovations
            </h2>
          </div>
          <button
            type="button"
            onClick={() => (firebaseUser ? navigate('/campus') : onOpenAuth('login'))}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#B69CFF] hover:text-[#F8F3FF] transition-colors whitespace-nowrap"
          >
            <span>Open CampusConnect</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-4">
            <h3 className="text-base font-bold text-[#F8F3FF]">Published Events</h3>
            {displayedEvents.length === 0 ? (
              <div className="rounded-2xl aurora-glass p-8 text-center text-sm text-[#CBBCE3]">
                No live events published yet. Verified college organizers can publish online, offline, or hybrid events from the Organizer Console.
              </div>
            ) : (
              displayedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl aurora-glass p-4 flex flex-col sm:flex-row gap-4 hover:border-[#B69CFF]/45 transition-colors"
                >
                  <div className="w-full sm:w-32 aspect-[4/3] rounded-xl overflow-hidden bg-[#49264D]/60 shrink-0">
                    {ev.imageUrl ? (
                      <img
                        src={ev.imageUrl}
                        alt={ev.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#B69CFF]">
                        <Calendar className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-[#CBBCE3] flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-[#FF7867]">{ev.category}</span>
                        <span>·</span>
                        <span>{ev.format}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">{ev.eventDate}</span>
                      </div>
                      <h4 className="text-base font-semibold text-[#F8F3FF] mt-1">{ev.title}</h4>
                      <p className="text-xs text-[#CBBCE3] mt-1 line-clamp-2">{ev.description}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs text-[#CBBCE3] font-mono tabular-nums">
                        {ev.registeredCount}/{ev.maxCapacity} registered
                      </span>
                      <button
                        type="button"
                        onClick={() => (firebaseUser || isDemoMode ? navigate('/campus') : onOpenAuth('signup'))}
                        className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF] whitespace-nowrap"
                      >
                        View on CampusConnect →
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-4">
            <h3 className="text-base font-bold text-[#F8F3FF]">Student Innovation Showcase</h3>
            {displayedProjects.length === 0 ? (
              <div className="rounded-2xl aurora-glass p-8 text-center text-sm text-[#CBBCE3]">
                No public showcase projects yet. Students can publish completed builds from My Projects.
              </div>
            ) : (
              displayedProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="rounded-2xl aurora-glass p-4 flex flex-col sm:flex-row gap-4 hover:border-[#B69CFF]/45 transition-colors"
                >
                  <div className="w-full sm:w-32 aspect-[4/3] rounded-xl overflow-hidden bg-[#302044] shrink-0">
                    {proj.coverImageUrl ? (
                      <img
                        src={proj.coverImageUrl}
                        alt={proj.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#FFB477]">
                        <Rocket className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-[#CBBCE3] flex items-center gap-2">
                        <span className="font-semibold text-[#B69CFF]">{proj.category}</span>
                        <span>·</span>
                        <span>{proj.status}</span>
                      </div>
                      <h4 className="text-base font-semibold text-[#F8F3FF] mt-1">{proj.title}</h4>
                      <p className="text-xs text-[#CBBCE3] mt-1 line-clamp-2">{proj.overview}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs text-[#CBBCE3] truncate">{proj.techStack.slice(0, 3).join(' · ')}</span>
                      <button
                        type="button"
                        onClick={() => (firebaseUser || isDemoMode ? navigate('/showcase') : onOpenAuth('signup'))}
                        className="text-xs font-semibold text-[#FFB477] hover:text-[#F8F3FF] whitespace-nowrap"
                      >
                        Explore Showcase →
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Platform Features Bento Grid */}
      <section id="features" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16 border-b border-[#B69CFF]/15">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB477]">Three Core Experiences</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
            Built for Students, Verified Colleges, Organizers, and Volunteers
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              tag: '01 · CampusConnect',
              title: 'Multi-College Events, Clubs & QR Check-In',
              desc: '14 categories across Online, Offline, and Hybrid formats with gated meeting URLs, QR participant passes, and student feedback.',
              icon: Compass,
              route: '/campus' as AppRoute,
            },
            {
              tag: '02 · IdeaForge AI',
              title: 'AI Project Blueprints & Task Boards',
              desc: 'Generate structured 14-section architectures, save and refine ideas, form TeamUp squads, and ship to Project Showcase.',
              icon: Lightbulb,
              route: '/ideaforge' as AppRoute,
            },
            {
              tag: '03 · Volunteering',
              title: 'Volunteer Applications, Duties & Hours',
              desc: 'Apply for campus volunteer shifts, receive assigned tasks, submit completion logs, and earn verified volunteer hours.',
              icon: HandHeart,
              route: '/volunteers' as AppRoute,
            },
            {
              tag: '04 · Certificates',
              title: 'Real PDF Certificates & QR Verification',
              desc: 'Organizers issue attendance-gated PDFs embedded with QR codes verifiable publicly by employers and faculty.',
              icon: Award,
              route: '/verify' as AppRoute,
            },
            {
              tag: '05 · StudyHub',
              title: 'Verified Academic Notes Library',
              desc: 'Upload, bookmark, and download course PDFs, lab manuals, and semester guides shared by verified peers.',
              icon: BookOpen,
              route: '/studyhub' as AppRoute,
            },
            {
              tag: '06 · Campus Operations',
              title: 'Institutional Verification & 6-Role RBAC',
              desc: 'Dedicated dashboards for Students, Faculty Mentors, Event Organizers, Club Coordinators, College Admins, and Platform Admins.',
              icon: Building2,
              route: '/college-admin' as AppRoute,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.tag} className="rounded-2xl aurora-glass p-6 flex flex-col justify-between hover:border-[#B69CFF]/40 transition-colors">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#B69CFF]">{card.tag}</span>
                    <Icon className="w-5 h-5 text-[#FF7867]" />
                  </div>
                  <h3 className="text-lg font-bold text-[#F8F3FF] mt-3">{card.title}</h3>
                  <p className="text-sm text-[#CBBCE3] mt-2 leading-relaxed">{card.desc}</p>
                </div>
                <div className="mt-5 pt-3 border-t border-[#B69CFF]/15">
                  <button
                    type="button"
                    onClick={() => (card.route === '/verify' || firebaseUser || isDemoMode ? navigate(card.route) : onOpenAuth('signup'))}
                    className="text-xs font-semibold text-[#FFB477] hover:text-[#F8F3FF] transition-colors"
                  >
                    Open Module →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works & Clubs Highlights */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16 border-b border-[#B69CFF]/15 space-y-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B69CFF]">How CampusForge Works</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
            From Campus Onboarding to Verified Credentials
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
            {[
              {
                step: 'STEP 01',
                title: 'Verify Your Campus Identity',
                desc: 'Students sign up with their college and degree; institutions submit verification credentials and approve Faculty, Event Organizers, and Club Coordinators.',
              },
              {
                step: 'STEP 02',
                title: 'Publish & Join Opportunities',
                desc: 'Organizers and clubs create online, offline, or hybrid events with College Admin review, QR tickets, and volunteer shift rosters.',
              },
              {
                step: 'STEP 03',
                title: 'Build With IdeaForge & Faculty',
                desc: 'Generate 14-section project blueprints, invite TeamUp teammates, and request Faculty mentorship or academic milestone reviews.',
              },
              {
                step: 'STEP 04',
                title: 'Check In & Earn PDF Proof',
                desc: 'Organizers mark attendance via QR pass or roster, unlocking verifiable PDF certificates backed by the public /verify registry.',
              },
            ].map((item) => (
              <div key={item.step} className="rounded-2xl aurora-glass p-5 space-y-2">
                <div className="text-xs font-mono font-bold text-[#FF7867]">{item.step}</div>
                <h3 className="text-base font-bold text-[#F8F3FF]">{item.title}</h3>
                <p className="text-xs text-[#CBBCE3] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl aurora-glass p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FFB477]">
              <Users className="w-4 h-4" /> Clubs, Societies & Role Workspaces
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-[#F8F3FF]">
              Dedicated Workspaces for Every Campus Responsibility
            </h3>
            <p className="text-sm text-[#CBBCE3] leading-relaxed">
              Club Coordinators run member rosters and society announcements, Faculty oversee academic classes and student project reviews, and Students can apply for staff roles anytime through the Role Request Center.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => (firebaseUser || isDemoMode ? navigate('/student/clubs') : onOpenAuth('signup'))}
              className="px-5 py-2.5 rounded-xl border border-[#B69CFF]/30 bg-[#302044]/75 hover:border-[#B69CFF]/60 text-xs sm:text-sm font-semibold text-[#F8F3FF]"
            >
              Explore Campus Clubs
            </button>
            <button
              type="button"
              onClick={() => (firebaseUser ? navigate('/student/role-requests') : onOpenAuth('signup'))}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-xs sm:text-sm font-semibold text-[#21152F]"
            >
              Apply for Faculty / Organizer
            </button>
          </div>
        </div>
      </section>

      {/* Public Certificate Verification Embedded Section */}
      <section id="verify-section" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16 border-b border-[#B69CFF]/15">
        <CertificateVerifyView navigate={navigate} embedded />
      </section>

      {/* About & Final CTA */}
      <section id="about" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="rounded-2xl aurora-glass-elevated p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative overflow-hidden">
          <div className="max-w-2xl relative z-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB477]">About CampusForge</p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#F8F3FF] mt-2" style={{ textWrap: 'balance' }}>
              Every Campus Opportunity, Verified & Connected.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#CBBCE3] leading-relaxed">
              CampusForge enforces strict role-based security, genuine database-backed operations, and real cryptographic PDF certificates—without invented filler metrics.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 relative z-10">
            <button
              type="button"
              onClick={() => (firebaseUser ? navigate(workspaceRoute) : onOpenAuth('signup'))}
              className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-sm font-semibold transition-all whitespace-nowrap min-h-[44px]"
            >
              {firebaseUser ? 'Go to Workspace' : 'Create Free Account'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/verify')}
              className="px-6 py-3.5 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/30 hover:border-[#B69CFF]/60 text-[#F8F3FF] text-sm font-semibold transition-colors whitespace-nowrap min-h-[44px]"
            >
              Verify a Certificate
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#B69CFF]/15 bg-[#21152F]/70 backdrop-blur-lg">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <CampusForgeLogo size="sm" showTagline />
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#CBBCE3]">
            <button type="button" onClick={() => navigate('/verify')} className="hover:text-[#F8F3FF]">
              Certificate Registry
            </button>
            <button type="button" onClick={() => setLegalModal('contact')} className="hover:text-[#F8F3FF]">
              Contact
            </button>
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-[#F8F3FF]">
              Privacy Policy
            </button>
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-[#F8F3FF]">
              Terms of Service
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <div className="aurora-glass-elevated rounded-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold text-[#F8F3FF]">
                {legalModal === 'privacy' ? 'Privacy Policy' : legalModal === 'terms' ? 'Terms of Service' : 'Contact CampusForge'}
              </h3>
              <button type="button" onClick={() => setLegalModal(null)} className="p-1.5 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-sm text-[#CBBCE3] space-y-3 leading-relaxed">
              {legalModal === 'privacy' && (
                <p>
                  CampusForge never exposes private email addresses or verification documents on public certificate verification pages or student directories.
                </p>
              )}
              {legalModal === 'terms' && (
                <p>
                  Only verified college administrators and organizers may publish official college events or issue institutional certificates.
                </p>
              )}
              {legalModal === 'contact' && (
                <p>Reach the CampusForge Platform Administration team for institutional onboarding inquiries.</p>
              )}
            </div>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-sm font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
