export function AuroraBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden bg-[#21152F] pointer-events-none select-none"
    >
      {/* Subtle deep atmospheric base wash */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 0%, rgba(73, 38, 77, 0.42) 0%, rgba(48, 32, 68, 0.25) 45%, rgba(33, 21, 47, 0.96) 100%)',
        }}
      />

      {/* 1. Purple floating gradient orb */}
      <div
        className="aurora-orb-1 absolute -top-36 -left-28 w-[34rem] h-[34rem] sm:w-[44rem] sm:h-[44rem] rounded-full blur-[110px] opacity-65"
        style={{
          background:
            'radial-gradient(circle at 40% 40%, rgba(182, 156, 255, 0.48) 0%, rgba(73, 38, 77, 0.55) 48%, rgba(48, 32, 68, 0) 76%)',
        }}
      />

      {/* 2. Pink / Magenta floating gradient orb */}
      <div
        className="aurora-orb-2 absolute top-[24%] -right-32 w-[32rem] h-[32rem] sm:w-[46rem] sm:h-[46rem] rounded-full blur-[125px] opacity-60"
        style={{
          background:
            'radial-gradient(circle at 55% 45%, rgba(73, 38, 77, 0.85) 0%, rgba(255, 120, 103, 0.36) 44%, rgba(48, 32, 68, 0) 76%)',
        }}
      />

      {/* 3. Orange / Coral floating gradient orb */}
      <div
        className="aurora-orb-3 absolute -bottom-40 left-[18%] w-[30rem] h-[30rem] sm:w-[42rem] sm:h-[42rem] rounded-full blur-[120px] opacity-55"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(255, 120, 103, 0.44) 0%, rgba(255, 180, 119, 0.34) 42%, rgba(33, 21, 47, 0) 75%)',
        }}
      />
    </div>
  );
}
