import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  CheckCircle2,
  FileSearch,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { AppRoute } from '../types';
import { useDemo } from '../context/DemoContext';
import { DEMO_CERTIFICATES } from '../data/demoSampleData';

interface VerificationPayload {
  valid: boolean;
  status: string;
  isDemoSample?: boolean;
  certificate?: {
    certificateCode: string;
    recipientName: string;
    collegeName: string;
    eventTitle: string;
    certificateType: string;
    roleOrAchievement: string;
    issueDate: string;
    issuerName: string;
    revokedAt?: string | null;
    revocationReason?: string;
  };
  error?: string;
}

export function CertificateVerifyView({
  navigate,
  embedded = false,
}: {
  navigate?: (route: AppRoute) => void;
  embedded?: boolean;
}) {
  const { isDemoMode } = useDemo();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerificationPayload | null>(null);

  const verifyCode = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.trim().toUpperCase();
      if (!clean) return;
      setLoading(true);
      setResult(null);

      try {
        if (isDemoMode) {
          const demoMatch = DEMO_CERTIFICATES.find((c) => c.certificateCode.toUpperCase() === clean);
          if (demoMatch) {
            setResult({
              valid: demoMatch.status === 'valid',
              status: demoMatch.status,
              isDemoSample: true,
              certificate: {
                certificateCode: demoMatch.certificateCode,
                recipientName: demoMatch.recipientName,
                collegeName: demoMatch.collegeName,
                eventTitle: demoMatch.eventTitle,
                certificateType: demoMatch.certificateType,
                roleOrAchievement: demoMatch.roleOrAchievement,
                issueDate: demoMatch.issueDate,
                issuerName: demoMatch.issuerName,
              },
            });
            return;
          }
        }

        const res = await fetch(`/api/certificates/verify/${encodeURIComponent(clean)}`);
        const data = await res.json();
        setResult(data);
      } catch {
        setResult({
          valid: false,
          status: 'error',
          error: 'Could not reach the certificate verification registry. Please try again.',
        });
      } finally {
        setLoading(false);
      }
    },
    [isDemoMode],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramCode = params.get('code');
    if (paramCode) {
      setCode(paramCode.toUpperCase());
      verifyCode(paramCode);
    }
  }, [verifyCode]);

  const content = (
    <div className="space-y-6">
      <div className="rounded-2xl aurora-glass p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">
              Public Credential Verification
            </p>
            <h1 className="mt-1.5 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">
              Verify a CampusForge Certificate
            </h1>
            <p className="mt-2 text-sm text-[#CBBCE3] max-w-2xl leading-relaxed">
              Enter the unique certificate code printed on any CampusForge PDF credential or scan its embedded QR code to confirm authenticity. Only public credential metadata is shown.
            </p>
          </div>
          {isDemoMode && (
            <button
              type="button"
              onClick={() => {
                const sampleCode = DEMO_CERTIFICATES[0].certificateCode;
                setCode(sampleCode);
                verifyCode(sampleCode);
              }}
              className="px-3.5 py-2 rounded-xl border border-[#FFB477]/40 bg-[#49264D]/65 text-xs font-semibold text-[#FFB477] hover:bg-[#49264D] transition-colors whitespace-nowrap min-h-[40px]"
            >
              Try DEMO Sample Code
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            verifyCode(code);
          }}
          className="mt-6 flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <FileSearch className="w-4 h-4 text-[#CBBCE3] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Enter certificate code (e.g., CF-2026-A1B2C3D4)"
              aria-label="Certificate Verification Code"
              className="w-full h-12 pl-11 pr-4 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm font-mono text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !code.trim()}
            className="h-12 px-6 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 disabled:opacity-50 text-[#21152F] text-sm font-semibold transition-all whitespace-nowrap"
          >
            {loading ? 'Verifying...' : 'Verify Credential'}
          </button>
        </form>
      </div>

      {result && (
        <div className="rounded-2xl aurora-glass-elevated p-6 md:p-8">
          {result.isDemoSample && (
            <div className="mb-4 rounded-xl bg-[#49264D]/70 border border-[#FFB477]/35 px-4 py-2.5 text-xs font-medium text-[#FFB477]">
              DEMO SAMPLE CREDENTIAL — Displayed only because Demo Mode is active. Live database records remain untouched.
            </div>
          )}

          {result.valid && result.certificate ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#B69CFF]/15">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
                    <ShieldCheck className="w-6 h-6 text-emerald-300" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                      Authentic & Active Credential
                    </p>
                    <h2 className="text-xl font-bold text-[#F8F3FF]">{result.certificate.recipientName}</h2>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#CBBCE3]">Verification Code</p>
                  <p className="font-mono text-sm font-bold text-[#B69CFF] tabular-nums">
                    {result.certificate.certificateCode}
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#CBBCE3]">
                    <Award className="w-4 h-4 text-[#FF7867]" />
                    Event / Program
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#F8F3FF]">{result.certificate.eventTitle}</p>
                </div>
                <div className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#CBBCE3]">
                    <Building2 className="w-4 h-4 text-[#B69CFF]" />
                    Issuing Institution
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#F8F3FF]">{result.certificate.collegeName}</p>
                </div>
                <div className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#CBBCE3]">
                    <Calendar className="w-4 h-4 text-[#FFB477]" />
                    Issue Date
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#F8F3FF] tabular-nums">
                    {result.certificate.issueDate}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#49264D]/55 border border-[#B69CFF]/20 p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <span className="text-[#CBBCE3]">Recognition Type: </span>
                  <span className="font-semibold text-[#F8F3FF] capitalize">
                    {result.certificate.certificateType} · {result.certificate.roleOrAchievement}
                  </span>
                </div>
                <div>
                  <span className="text-[#CBBCE3]">Authorized By: </span>
                  <span className="font-semibold text-[#F8F3FF]">{result.certificate.issuerName}</span>
                </div>
              </div>
            </div>
          ) : result.status === 'revoked' && result.certificate ? (
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#FF7867]/15 border border-[#FF7867]/40 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6 text-[#FF7867]" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-[#FF7867]">Certificate Revoked</h2>
                <p className="text-sm text-[#F8F3FF]">
                  Credential <span className="font-mono font-semibold">{result.certificate.certificateCode}</span> issued to{' '}
                  <span className="font-semibold">{result.certificate.recipientName}</span> for{' '}
                  <span className="font-semibold">{result.certificate.eventTitle}</span> has been revoked by the issuing authority.
                </p>
                {result.certificate.revocationReason && (
                  <p className="text-xs text-[#CBBCE3]">Reason: {result.certificate.revocationReason}</p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#FF7867]/15 border border-[#FF7867]/40 flex items-center justify-center shrink-0">
                <XCircle className="w-6 h-6 text-[#FF7867]" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#F8F3FF]">No Matching Certificate Found</h2>
                <p className="mt-1 text-sm text-[#CBBCE3]">
                  {result.error || 'Double-check the certificate code and try again. Valid certificates are registered immediately upon issuance.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-transparent text-[#F8F3FF]">
      <header className="border-b border-[#B69CFF]/15 bg-[#21152F]/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#B69CFF] via-[#49264D] to-[#FF7867] text-[#F8F3FF] font-bold flex items-center justify-center text-sm border border-[#B69CFF]/30">
              CF
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-[#F8F3FF]">CampusForge</span>
              <span className="ml-2 text-xs text-[#CBBCE3]">Credential Registry</span>
            </div>
          </div>
          {navigate && (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#302044]/75 text-sm font-medium text-[#F8F3FF] hover:border-[#B69CFF]/45 transition-colors min-h-[40px]"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to CampusForge
            </button>
          )}
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">{content}</main>
      <footer className="max-w-5xl mx-auto px-4 sm:px-6 py-6 text-xs text-[#CBBCE3] flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-[#B69CFF]" />
        Every CampusForge credential is cryptographically coded and verified against institutional attendance records.
      </footer>
    </div>
  );
}
