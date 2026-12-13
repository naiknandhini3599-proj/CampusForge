import { useCallback, useEffect, useState } from 'react';
import { Award, Copy, Download, ExternalLink, ShieldCheck, ShieldX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import { DEMO_CERTIFICATES } from '../data/demoSampleData';
import type { AppRoute, CertificateItem } from '../types';

export function CertificatesWallet({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { toast } = useAuth();
  const { isDemoMode } = useDemo();
  const [certs, setCerts] = useState<CertificateItem[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const loadCertificates = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setCerts(DEMO_CERTIFICATES);
        return;
      }
      const res = await authFetch('/api/certificates/mine');
      if (res.ok) {
        const data = await res.json();
        setCerts(data.certificates || []);
      }
    } catch {
      toast('Could not load your certificates.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadCertificates();
  }, [loadCertificates]);

  const handleDownloadPdf = async (cert: CertificateItem) => {
    if (isDemoMode) {
      toast('Sample Demo certificate preview cannot be downloaded as a live institutional PDF.', 'info');
      return;
    }
    setDownloadingId(cert.id);
    try {
      const res = await authFetch(`/api/certificates/${cert.id}/download`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Failed to download certificate PDF', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cert.certificateCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`Downloaded ${cert.certificateCode}.pdf`, 'success');
    } catch {
      toast('Network error downloading PDF.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCopyVerifyLink = async (code: string) => {
    const url = `${window.location.origin}/verify?code=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Public verification URL copied to clipboard.', 'success');
    } catch {
      toast('Verification code: ' + code, 'info');
    }
  };

  const filtered = certs.filter((c) => (filter === 'all' ? true : c.certificateType === filter));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">Verified Credentials</p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">My Certificates</h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Official PDF certificates issued after verified event attendance or volunteer completion, each with a QR verification code.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/verify')}
          className="px-4 py-2.5 rounded-xl aurora-glass border border-[#B69CFF]/25 text-sm font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/50 transition-colors min-h-[40px]"
        >
          Open Public Verifier
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'participant', 'volunteer', 'club_member', 'leadership', 'winner', 'coordinator'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilter(t)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize transition-colors ${
              filter === t
                ? 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]'
                : 'aurora-glass text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            {t === 'all' ? `All (${certs.length})` : t.replace('_', ' ')}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-48 rounded-2xl aurora-glass animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-12 text-center">
          <Award className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
          <h3 className="mt-3 text-base font-bold text-[#F8F3FF]">No certificates earned yet</h3>
          <p className="mt-1 text-sm text-[#CBBCE3] max-w-md mx-auto">
            Register for verified campus events, check in at the session, or complete volunteer shifts to earn downloadable PDF certificates.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filtered.map((cert) => (
            <div key={cert.id} className="rounded-2xl aurora-glass p-6 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <span className="font-mono text-xs font-semibold text-[#B69CFF] tabular-nums">
                    {cert.certificateCode}
                  </span>
                  {cert.status === 'valid' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                      <ShieldCheck className="w-4 h-4" /> Valid
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF7867]">
                      <ShieldX className="w-4 h-4" /> Revoked
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-lg font-bold text-[#F8F3FF]">{cert.eventTitle}</h2>
                <p className="mt-1 text-xs text-[#CBBCE3]">
                  {cert.collegeName} · <span className="capitalize font-medium text-[#FFB477]">{cert.certificateType}</span> · {cert.roleOrAchievement}
                </p>
                <div className="mt-3 pt-3 border-t border-[#B69CFF]/15 text-xs text-[#CBBCE3] flex flex-wrap justify-between gap-2">
                  <span>Issued {cert.issueDate}</span>
                  <span>Signed by {cert.issuerName}</span>
                </div>
                {cert.status === 'revoked' && cert.revocationReason && (
                  <p className="mt-2 text-xs text-[#FF7867]">Revocation reason: {cert.revocationReason}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={downloadingId === cert.id}
                  onClick={() => handleDownloadPdf(cert)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs font-semibold transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingId === cert.id ? 'Preparing PDF...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyVerifyLink(cert.certificateCode)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/50"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState({}, '', `/verify?code=${encodeURIComponent(cert.certificateCode)}`);
                    navigate('/verify');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Verify
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
