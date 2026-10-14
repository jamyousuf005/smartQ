'use client';

import React from 'react';

interface LoadingScreenProps {
  category?: string;
  headline?: string;
  subtext?: string;
  progress?: number;
  step?: string;
  error?: string | null;
  onRetry?: () => void;
  logoSrc?: string;
}

export function LoadingScreen({
  category = "Supabase Authentication",
  headline = "Verifying ClinicQ Session...",
  subtext = "Validating user session and synchronizing profile with PostgreSQL database.",
  progress = 50,
  step = "Step 2 of 4: Profiles Table Lookup",
  error = null,
  onRetry,
  logoSrc = "/clinicq-logo.png",
}: LoadingScreenProps) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50/80 via-blue-50/50 to-slate-50/90 text-slate-800 antialiased flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
      <style jsx global>{`
        /* Silky, organic float physics with zero sub-pixel distortion */
        @keyframes logoFloatSilky {
          0%, 100% {
            transform: translate3d(0, 0, 0);
            animation-timing-function: cubic-bezier(0.42, 0, 0.58, 1);
          }
          50% {
            transform: translate3d(0, -16px, 0);
            animation-timing-function: cubic-bezier(0.42, 0, 0.58, 1);
          }
        }

        /* Synchronized atmospheric ground shadow */
        @keyframes shadowBreatheSilky {
          0%, 100% {
            transform: scale(1.02, 1);
            opacity: 0.55;
            filter: blur(8px);
            animation-timing-function: cubic-bezier(0.42, 0, 0.58, 1);
          }
          50% {
            transform: scale(0.78, 0.75);
            opacity: 0.22;
            filter: blur(14px);
            animation-timing-function: cubic-bezier(0.42, 0, 0.58, 1);
          }
        }

        @keyframes spinClockwise {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes spinCounterClockwise {
          from { transform: rotate(0deg); }
          to { transform: rotate(-360deg); }
        }

        @keyframes counterSpinCW {
          from { transform: rotate(0deg); }
          to { transform: rotate(-360deg); }
        }
        @keyframes counterSpinCCW {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        .cq-orbit-spin-cw-fast {
          animation: spinClockwise 10s linear infinite;
        }
        .cq-orbit-spin-ccw-mid {
          animation: spinCounterClockwise 18s linear infinite;
        }
        .cq-orbit-spin-cw-slow {
          animation: spinClockwise 28s linear infinite;
        }

        .cq-counter-rotate-cw-slow {
          animation: counterSpinCW 28s linear infinite;
        }
        .cq-counter-rotate-ccw-mid {
          animation: counterSpinCCW 18s linear infinite;
        }

        .cq-bounce-active {
          animation: logoFloatSilky 2.4s ease-in-out infinite;
          will-change: transform;
          transform: translateZ(0);
          backface-visibility: hidden;
          -webkit-backface-visibility: hidden;
        }
        .cq-shadow-active {
          animation: shadowBreatheSilky 2.4s ease-in-out infinite;
          will-change: transform, opacity, filter;
        }

        @keyframes cq-pulse-ring {
          0% { transform: scale(0.96); opacity: 0.5; }
          50% { transform: scale(1.04); opacity: 0.22; }
          100% { transform: scale(0.96); opacity: 0.5; }
        }
        .cq-animate-ring-pulse {
          animation: cq-pulse-ring 4.5s ease-in-out infinite;
        }
      `}</style>

      {/* Atmospheric Ambient Glows */}
      <div className="fixed top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-br from-teal-400/20 via-blue-500/15 to-teal-200/10 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="fixed top-10 left-10 w-80 h-80 bg-teal-300/15 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="fixed bottom-12 right-10 w-96 h-96 bg-blue-400/15 rounded-full blur-3xl pointer-events-none -z-10" />

      {error ? (
        /* Error Display Card */
        <div className="w-full max-w-md bg-white/95 backdrop-blur-xl rounded-3xl p-8 shadow-[0_20px_50px_rgba(239,68,68,0.12)] border border-red-100 text-center relative z-20 animate-in fade-in zoom-in-95 duration-300">
          <div className="w-16 h-16 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-sm border border-red-100">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Something Went Wrong</h2>
          <p className="text-slate-600 mb-6 text-sm leading-relaxed">{error}</p>
          <div className="flex flex-col gap-2.5">
            <button
              onClick={onRetry || (() => { window.location.href = '/'; })}
              className="w-full py-3.5 bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-xl font-semibold shadow-lg shadow-teal-500/25 transition-all hover:scale-[1.01] active:scale-[0.99]"
            >
              Go Back Home
            </button>
          </div>
        </div>
      ) : (
        /* Main Hero Loading Arena */
        <main className="flex-1 flex flex-col items-center justify-center w-full max-w-xl mx-auto z-10 text-center">
          {/* Orbital Revolving Stage */}
          <div className="relative flex flex-col items-center justify-center my-4">
            {/* Concentric Planetary Orbits */}
            <div className="absolute top-[80px] sm:top-[96px] left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none w-[500px] h-[500px] flex items-center justify-center">
              {/* Core Aura */}
              <div className="absolute w-72 h-72 rounded-full bg-gradient-to-br from-teal-400/25 via-blue-500/15 to-transparent blur-3xl cq-animate-ring-pulse" />

              {/* Orbit 3 (Outer): Dotted Ring (~420px) */}
              <div className="absolute w-[390px] h-[390px] sm:w-[430px] sm:h-[430px] rounded-full border border-dashed border-teal-300/45 cq-orbit-spin-cw-slow flex items-center justify-center shadow-[0_0_20px_rgba(45,212,191,0.06)]">
                {/* Node 1 */}
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <div className="relative cq-counter-rotate-cw-slow flex items-center justify-center">
                    <div className="absolute -inset-1 rounded-full bg-teal-400/35 blur-sm animate-pulse" />
                    <div className="relative px-2.5 py-0.5 rounded-full bg-white/95 border border-teal-200/90 shadow-[0_2px_10px_rgba(20,184,166,0.15)] flex items-center gap-1.5 backdrop-blur-md">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-ping" />
                      <span className="text-[9px] font-mono font-bold text-teal-800 tracking-wider">CLINICQ</span>
                    </div>
                  </div>
                </div>

                {/* Node 2 */}
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2">
                  <div className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-blue-600 to-teal-400 shadow-md shadow-blue-500/35 ring-2 ring-white" />
                </div>
                {/* Node 3 */}
                <div className="absolute top-1/2 -right-1.5 -translate-y-1/2">
                  <div className="w-2.5 h-2.5 rounded-full bg-teal-400 shadow-sm shadow-teal-400/60 ring-2 ring-white" />
                </div>
                {/* Node 4 */}
                <div className="absolute top-1/2 -left-1.5 -translate-y-1/2">
                  <div className="w-2 h-2 rounded-full bg-blue-300/90 shadow-sm ring-1 ring-white" />
                </div>
              </div>

              {/* Orbit 2 (Middle): Ring (~320px) Revolving Counter-Clockwise */}
              <div className="absolute w-[290px] h-[290px] sm:w-[320px] sm:h-[320px] rounded-full border border-teal-400/30 cq-orbit-spin-ccw-mid flex items-center justify-center shadow-[0_0_15px_rgba(45,212,191,0.05)]">
                {/* Medical Cross */}
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                  <div className="cq-counter-rotate-ccw-mid p-1.5 rounded-xl bg-white/95 border border-teal-200/90 shadow-[0_2px_8px_rgba(20,184,166,0.12)] text-teal-600 flex items-center justify-center backdrop-blur-sm">
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                      <path clipRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" fillRule="evenodd" />
                    </svg>
                  </div>
                </div>
                {/* Pulse Vital */}
                <div className="absolute top-1/2 -right-3.5 -translate-y-1/2">
                  <div className="cq-counter-rotate-ccw-mid p-1.5 rounded-xl bg-white/95 border border-blue-200/90 shadow-[0_2px_8px_rgba(37,99,235,0.12)] text-blue-600 flex items-center justify-center backdrop-blur-sm">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path d="M3 12h4l3 8 4-16 3 8h4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                </div>
                {/* Queue Arrow */}
                <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2">
                  <div className="cq-counter-rotate-ccw-mid px-2 py-1 rounded-xl bg-white/95 border border-teal-200/90 shadow-[0_2px_8px_rgba(20,184,166,0.12)] flex items-center gap-1 text-teal-600 backdrop-blur-sm">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path d="M13 7l5 5m0 0l-5 5m5-5H6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <div className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-ping" />
                  </div>
                </div>
                {/* Sync Radar */}
                <div className="absolute top-1/2 -left-3.5 -translate-y-1/2">
                  <div className="cq-counter-rotate-ccw-mid p-1.5 rounded-xl bg-white/95 border border-slate-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.06)] text-teal-700 flex items-center justify-center backdrop-blur-sm">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Orbit 1 (Inner): Fast Clockwise */}
              <div className="absolute w-[210px] h-[210px] sm:w-[240px] sm:h-[240px] rounded-full border border-teal-300/40 border-t-teal-500/85 border-b-blue-500/85 cq-orbit-spin-cw-fast flex items-center justify-center">
                <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-teal-500 shadow-[0_0_10px_rgba(20,184,166,0.6)] ring-2 ring-white" />
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-blue-600 shadow-[0_0_10px_rgba(37,99,235,0.6)] ring-2 ring-white" />
              </div>
            </div>

            {/* Subtle Radiant Pulse Rings */}
            <div className="absolute -inset-8 rounded-full border border-teal-300/35 cq-animate-ring-pulse pointer-events-none" />

            {/* Elevated Hero Logo Card (Crisp high-DPI rendering, glassmorphic depth) */}
            <div className="relative z-10 w-48 h-40 sm:w-56 sm:h-48 rounded-2xl bg-white/95 backdrop-blur-xl p-2 shadow-[0_16px_40px_-10px_rgba(20,184,166,0.18),0_4px_16px_-2px_rgba(0,0,0,0.04)] border border-white/80 ring-1 ring-teal-500/15 flex flex-col items-center justify-center cq-bounce-active transition-all">
              {/* Subtle glass reflection highlight */}
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-teal-500/5 via-white/40 to-blue-500/5 pointer-events-none" />

              {/* Crisp Fitted Logo Asset */}
              <div className="w-full h-full flex items-center justify-center relative z-10">
                <img
                  src={logoSrc}
                  alt="ClinicQ Logo"
                  className="w-auto h-auto max-h-full max-w-full object-contain pointer-events-none bg-transparent"
                  style={{
                    transform: 'translateZ(0)',
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }}
                />
              </div>

              {/* Status pulse dot jewel */}
              <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-gradient-to-br from-teal-400 to-teal-600 border-2 border-white flex items-center justify-center shadow-[0_0_12px_rgba(20,184,166,0.6)]">
                <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              </div>
            </div>

            {/* Synchronized Ground Shadow */}
            <div className="w-40 sm:w-44 h-3.5 rounded-full bg-gradient-to-r from-teal-950/20 via-blue-950/25 to-teal-950/20 cq-shadow-active mt-4" />
          </div>

          {/* Dynamic Status Section (generous clearance below orbital radius) */}
          <div className="w-full mt-24 sm:mt-28 flex flex-col items-center max-w-lg z-20">
            {/* Dynamic Headline with Project Theme Gradient */}
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight bg-teal-600 bg-clip-text text-transparent transition-all duration-300 pb-1 text-center">
              {headline}
            </h1>
          </div>
          
        </main>
      )}
    </div>
  );
}
