import React from 'react';

interface CampusForgeLogoProps {
  variant?: 'mark' | 'wordmark' | 'full';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-9 h-9', svg: 36, title: 'text-base', tagline: 'text-[10px]' },
  md: { box: 'w-10 h-10', svg: 40, title: 'text-lg', tagline: 'text-[11px]' },
  lg: { box: 'w-12 h-12', svg: 48, title: 'text-xl', tagline: 'text-xs' },
} as const;

export function CampusForgeMark({ size = 'md', className = '' }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const dim = SIZE_MAP[size];
  return (
    <span
      className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#302044] to-[#21152F] border border-[#B69CFF]/30 shadow-[0_8px_24px_rgba(182,156,255,0.22)] shrink-0 ${dim.box} ${className}`}
      aria-hidden="true"
    >
      <svg
        width={dim.svg * 0.78}
        height={dim.svg * 0.78}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="cfAuroraArc" x1="6" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B69CFF" />
            <stop offset="55%" stopColor="#FF7867" />
            <stop offset="100%" stopColor="#FFB477" />
          </linearGradient>
          <linearGradient id="cfPillarGrad" x1="18" y1="14" x2="30" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8F3FF" />
            <stop offset="100%" stopColor="#B69CFF" />
          </linearGradient>
        </defs>
        {/* Outer geometric faceted C frame */}
        <path
          d="M27.5 11.2L23.2 7.5H14.5L7.5 14.5V25.5L14.5 32.5H23.2L27.5 28.8"
          stroke="url(#cfAuroraArc)"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Integrated Campus Pillars inside the C cavity */}
        <rect x="16.5" y="19.5" width="3.2" height="7" rx="1" fill="url(#cfPillarGrad)" />
        <rect x="21.4" y="15.5" width="3.2" height="11" rx="1" fill="url(#cfPillarGrad)" />
        {/* Roofline / Innovation Bridge */}
        <path
          d="M15.2 28.2H26.4"
          stroke="#B69CFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.7"
        />
        {/* Apex Innovation Spark */}
        <path
          d="M31.2 10.2L32.6 13.4L35.8 14.8L32.6 16.2L31.2 19.4L29.8 16.2L26.6 14.8L29.8 13.4L31.2 10.2Z"
          fill="#FFB477"
        />
      </svg>
    </span>
  );
}

export function CampusForgeLogo({
  variant = 'full',
  size = 'md',
  showTagline = false,
  className = '',
}: CampusForgeLogoProps) {
  const dim = SIZE_MAP[size];

  if (variant === 'mark') {
    return <CampusForgeMark size={size} className={className} />;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <CampusForgeMark size={size} />
      <span className="flex flex-col leading-none text-left">
        <span className={`font-bold tracking-tight text-[#F8F3FF] ${dim.title}`}>
          Campus<span className="bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] bg-clip-text text-transparent">Forge</span>
        </span>
        {showTagline && (
          <span className={`mt-1 font-medium text-[#CBBCE3] tracking-wide ${dim.tagline}`}>
            Your Campus. Your Ideas. Your Innovation.
          </span>
        )}
      </span>
    </span>
  );
}
