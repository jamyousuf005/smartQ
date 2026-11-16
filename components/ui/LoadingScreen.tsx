'use client';

import React, { useState } from 'react';

interface LoadingScreenProps {
  category?: string;
  headline?: string;
  subtext?: string;
  progress?: number;
  step?: string;
  error?: string | null;
  onRetry?: () => void;
  logoSrc?: string;
  videoWebmSrc?: string;
  videoMp4Src?: string;
  backgroundColor?: string;
}

export function LoadingScreen({
  error = null,
  onRetry,
  videoWebmSrc = "/ClinicQ-loading.webm",
  videoMp4Src = "/ClinicQ-loading.mp4",
  backgroundColor = "bg-white",
}: LoadingScreenProps) {
  const [isVideoReady, setIsVideoReady] = useState(false);

  if (error) {
    return (
      <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-6 text-center">
        <div className="w-full max-w-md bg-white/95 backdrop-blur-xl rounded-3xl p-8 shadow-2xl border border-red-100 animate-in fade-in zoom-in-95 duration-300">
          <div className="w-16 h-16 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-red-100">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Something Went Wrong</h2>
          <p className="text-slate-600 mb-6 text-sm leading-relaxed">{error}</p>
          <button
            onClick={onRetry || (() => { window.location.href = '/'; })}
            className="w-full py-3.5 bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-xl font-semibold shadow-lg shadow-teal-500/25 transition-all"
          >
            Go Back Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-50 w-screen h-screen overflow-hidden ${backgroundColor} flex items-center justify-center`}
    >
      <video
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        onPlaying={() => setIsVideoReady(true)}
        onLoadedData={() => setIsVideoReady(true)}
        className={`w-full h-full object-cover pointer-events-none transition-opacity duration-300 ease-out ${
          isVideoReady ? "opacity-100" : "opacity-0"
        }`}
      >
        <source src={videoWebmSrc} type="video/webm" />
        <source src={videoMp4Src} type="video/mp4" />
      </video>
    </div>
  );
}
