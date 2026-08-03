'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, ArrowRight, Heart, Calendar, Users, Smile, Sparkles, Shield } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import CustomSignIn from './CustomSignIn';
import CustomSignUp from './CustomSignUp';
import CustomForgotPassword from './CustomForgotPassword';

// Types
type FlowStep = 'splash' | 'slides' | 'name-entry' | 'hello' | 'auth-landing' | 'admin-auth-landing' | 'sign-in' | 'sign-up' | 'forgot-password';

// Component: StartPage (Main Orchestrator)
export default function StartPage() {
  const router = useRouter();
  const supabase = createClient();
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsLoaded(true);
      if (user) setIsSignedIn(true);
    });
  }, [supabase]);

  const [step, setStep] = useState<FlowStep>('splash');
  const [userName, setUserName] = useState('');
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const stepParam = params.get('step') as FlowStep;
      const errorParam = params.get('error');
      
      const savedStep = sessionStorage.getItem('clinicq_auth_step') as FlowStep;
      const hasSeenOnboarding = localStorage.getItem('hasSeenOnboarding');

      if (stepParam) {
        setStep(stepParam);
        sessionStorage.setItem('clinicq_auth_step', stepParam);
      } else if (savedStep && !['splash', 'slides', 'name-entry', 'hello'].includes(savedStep)) {
        setStep(savedStep);
      } else if (hasSeenOnboarding === 'true') {
        setStep('sign-in');
      }

      if (errorParam === 'role_mismatch') {
        setAuthError('Please use a different email for admin access, or contact an administrator to upgrade your role.');
      } else if (errorParam === 'sync_failed') {
        setAuthError('Something went wrong while setting up your account. Please try again.');
      }
      
      // Clean URL params after reading
      if (stepParam || errorParam) {
        window.history.replaceState({}, '', '/');
      }
    }
  }, []);

  // Save step to sessionStorage whenever it changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('clinicq_auth_step', step);
      if (['auth-landing', 'sign-in', 'sign-up', 'admin-auth-landing'].includes(step)) {
        localStorage.setItem('hasSeenOnboarding', 'true');
      }
    }
  }, [step]);

  // Handle redirect if already signed in
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.push('/auth-callback');
    }
  }, [isLoaded, isSignedIn, router]);

  if (!isLoaded || isSignedIn) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-4">
        <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const handleRoleSelection = async (role: 'patient' | 'admin', action: 'sign-in' | 'sign-up' | 'google') => {
    localStorage.setItem('selectedRole', role);

    if (action === 'google') {
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth-callback`,
        }
      });
      return;
    }

    if (action === 'sign-up') {
      setStep('sign-up');
    } else {
      setStep('sign-in');
    }
  };

  // Render current step
  switch (step) {
    case 'splash':
      return <SplashScreen onGetStarted={() => setStep('slides')} />;
    case 'slides':
      return <OnboardingSlides onComplete={() => setStep('name-entry')} onBack={() => setStep('splash')} />;
    case 'name-entry':
      return <InteractiveNameEntry onContinue={(name) => { setUserName(name); setStep('hello'); }} />;
    case 'hello':
      return <PersonalizedHello name={userName} onContinue={() => setStep('auth-landing')} />;
    case 'auth-landing':
      return (
        <AuthLanding
          onSignUp={() => handleRoleSelection('patient', 'sign-up')}
          onSignIn={() => handleRoleSelection('patient', 'sign-in')}
          onGoogleSignIn={() => handleRoleSelection('patient', 'google')}
          onAdminClick={() => setStep('admin-auth-landing')}
        />
      );
    case 'admin-auth-landing':
      return (
        <AdminAuthLanding
          onSignIn={() => { setAuthError(''); handleRoleSelection('admin', 'sign-in'); }}
          onSignUp={() => { setAuthError(''); handleRoleSelection('admin', 'sign-up'); }}
          onGoogleSignIn={() => { setAuthError(''); handleRoleSelection('admin', 'google'); }}
          onBack={() => { setAuthError(''); setStep('auth-landing'); }}
          error={authError}
        />
      );
    case 'sign-in':
      return <CustomSignIn onSignUpClick={() => setStep('sign-up')} onForgotPasswordClick={() => setStep('forgot-password')} onBack={() => setStep('auth-landing')} />;
    case 'sign-up':
      return <CustomSignUp onSignInClick={() => setStep('sign-in')} onBack={() => setStep('auth-landing')} />;
    case 'forgot-password':
      return <CustomForgotPassword onBack={() => setStep('sign-in')} />;
    default:
      return <SplashScreen onGetStarted={() => setStep('slides')} />;
  }
}

// ----------------------------------------------------------------------
// Sub-components
// ----------------------------------------------------------------------

function SplashScreen({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex flex-col items-center justify-between p-6">
      <div className="flex-1 flex items-center justify-center">
        <motion.div
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.1 }}
          className="text-center"
        >
          <div className="w-24 h-24 bg-gradient-to-br from-teal-500 to-blue-600 rounded-3xl flex items-center justify-center mx-auto shadow-2xl mb-6">
            <Heart className="w-12 h-12 text-white" />
          </div>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="text-4xl text-gray-900 mb-3 font-bold"
          >
            ClinicQ
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="text-lg text-gray-600"
          >
            Your health, simplified
          </motion.p>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="flex gap-2 mb-6"
      >
        <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ repeat: Infinity, duration: 1.5 }} className="w-2 h-2 rounded-full bg-teal-600" />
        <div className="w-2 h-2 rounded-full bg-gray-300" />
        <div className="w-2 h-2 rounded-full bg-gray-300" />
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }} className="w-full max-w-md">
        <Button onClick={onGetStarted} className="w-full h-14 text-lg bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-xl">
          Get Started
        </Button>
      </motion.div>
    </div>
  );
}

const slides = [
  { id: 1, icon: Heart, title: 'Smarter clinic management', description: 'Everything you need to manage your healthcare in one place', color: 'from-teal-100 to-teal-200', iconColor: 'text-teal-600' },
  { id: 2, icon: Calendar, title: 'Book, manage, and track — all in one place', description: 'Schedule appointments, track tokens, and manage your health records seamlessly', color: 'from-blue-100 to-blue-200', iconColor: 'text-blue-600' },
  { id: 3, icon: Users, title: 'Built for patients and clinics alike', description: 'A comprehensive platform designed for everyone in the healthcare ecosystem', color: 'from-purple-100 to-purple-200', iconColor: 'text-purple-600' },
];

function OnboardingSlides({ onComplete, onBack }: { onComplete: () => void; onBack: () => void }) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const isLastSlide = currentSlide === slides.length - 1;

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex flex-col p-6">
      <div className="flex-1 flex flex-col items-center justify-center max-w-md mx-auto w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSlide}
            initial={{ opacity: 0, x: 100 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -100 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="w-full"
          >
            <div className="flex justify-center mb-12">
              <div className={`w-32 h-32 bg-gradient-to-br ${slides[currentSlide].color} rounded-3xl flex items-center justify-center`}>
                {(() => {
                  const Icon = slides[currentSlide].icon;
                  return <Icon className={`w-16 h-16 ${slides[currentSlide].iconColor}`} />;
                })()}
              </div>
            </div>
            <div className="text-center space-y-4 mb-12">
              <h1 className="text-3xl font-bold text-gray-900 leading-tight">{slides[currentSlide].title}</h1>
              <p className="text-lg text-gray-600 leading-relaxed">{slides[currentSlide].description}</p>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="max-w-md mx-auto w-full space-y-6">
        <div className="flex justify-center gap-2">
          {slides.map((_, index) => (
            <div key={index} className={`h-2 rounded-full transition-all ${index === currentSlide ? 'w-8 bg-teal-600' : 'w-2 bg-gray-300'}`} />
          ))}
        </div>
        <div className="flex items-center justify-between">
          <Button variant="ghost" onClick={() => currentSlide === 0 ? onBack() : setCurrentSlide(currentSlide - 1)} className="flex items-center gap-2">
            <ArrowLeft className="w-5 h-5" /> Back
          </Button>
          <Button onClick={() => isLastSlide ? onComplete() : setCurrentSlide(currentSlide + 1)} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white px-8 h-12">
            {isLastSlide ? "Let's set you up" : 'Next'} <ArrowRight className="w-5 h-5" />
          </Button>
        </div>
        <p className="text-center text-sm text-gray-500">Swipe to navigate →</p>
      </div>
    </div>
  );
}

function InteractiveNameEntry({ onContinue }: { onContinue: (name: string) => void }) {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) onContinue(name.trim());
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.2 }} className="flex justify-center mb-8">
          <div className="w-20 h-20 bg-gradient-to-br from-teal-500 to-blue-600 rounded-full flex items-center justify-center shadow-lg">
            <Smile className="w-10 h-10 text-white" />
          </div>
        </motion.div>
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="text-3xl font-bold text-gray-900 text-center mb-8">
          What should we call you?
        </motion.h1>
        <motion.form initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} onSubmit={handleSubmit} className="space-y-6">
          <div className="relative">
            <Input type="text" placeholder="Enter your name" value={name} onChange={(e) => setName(e.target.value)} className="h-14 text-lg text-center border-2 focus:border-teal-500 transition-all rounded-xl bg-white" autoFocus required />
            <motion.div initial={{ scaleX: 0 }} className="absolute  left-0 right-0 h-0.5 bg-gradient-to-r from-teal-500 to-blue-600 rounded-b-xl" style={{ transformOrigin: 'left' }} />
          </div>
          <Button type="submit" disabled={!name.trim()} className="w-full h-14 text-lg bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed rounded-xl">
            Continue
          </Button>
        </motion.form>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="text-center text-sm text-gray-500 mt-6">
          We'll use this to personalize your experience
        </motion.p>
      </motion.div>
    </div>
  );
}

function PersonalizedHello({ name, onContinue }: { name: string; onContinue: () => void }) {
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    setShowConfetti(true);
    const timer = setTimeout(() => setShowConfetti(false), 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6 relative overflow-hidden">
      {showConfetti && (
        <>
          {[...Array(20)].map((_, i) => (
            <motion.div key={i} initial={{ y: -100, x: Math.random() * (typeof window !== 'undefined' ? window.innerWidth : 500), opacity: 1 }} animate={{ y: (typeof window !== 'undefined' ? window.innerHeight : 800) + 100, opacity: 0, rotate: Math.random() * 360 }} transition={{ duration: 2 + Math.random() * 2, delay: Math.random() * 0.5 }} className="absolute w-3 h-3 rounded-full" style={{ backgroundColor: ['#14b8a6', '#3b82f6', '#a855f7', '#f59e0b'][i % 4] }} />
          ))}
        </>
      )}
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring' }} className="w-full max-w-md text-center z-10">
        <motion.div initial={{ scale: 0, rotate: -180 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.2 }} className="flex justify-center mb-8">
          <div className="w-24 h-24 bg-gradient-to-br from-teal-500 to-blue-600 rounded-full flex items-center justify-center shadow-2xl">
            <Sparkles className="w-12 h-12 text-white" />
          </div>
        </motion.div>
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="text-4xl font-bold text-gray-900 mb-4">
          Hello, {name}! 👋
        </motion.h1>
        <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="text-lg text-gray-600 mb-12">
          Welcome to ClinicQ. Let's get you started.
        </motion.p>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
          <Button onClick={onContinue} className="w-full h-14 text-lg bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-xl">
            Let's go →
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}

function AuthLanding({ onSignUp, onSignIn, onGoogleSignIn, onAdminClick }: { onSignUp: () => void; onSignIn: () => void; onGoogleSignIn: () => void; onAdminClick: () => void }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <Card className="rounded-3xl shadow-xl border-none">
          <CardHeader className="text-center space-y-2 mb-4">
            <div className="w-16 h-16 bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <Heart className="w-8 h-8 text-white" />
            </div>
            <CardTitle className="text-2xl font-bold text-gray-900">Join ClinicQ</CardTitle>
            <CardDescription className="text-gray-500">How would you like to continue?</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button onClick={onSignUp} className="w-full h-14 text-lg bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-xl shadow-md">
              Create an Account
            </Button>
            <Button onClick={onSignIn} variant="outline" className="w-full h-14 text-lg rounded-xl border-2 text-gray-700 hover:bg-gray-50">
              Sign In
            </Button>

            <div className="relative py-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-gray-200"></span>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2 text-gray-500">Or continue with</span>
              </div>
            </div>

            <Button onClick={onGoogleSignIn} variant="outline" className="w-full h-14 text-lg rounded-xl border-2 flex items-center justify-center gap-2 text-gray-700 hover:bg-gray-50">
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="currentColor" d="M12 23c2.97 0 5.48-.98 7.31-2.67l-3.57-2.77c-1.01.67-2.28 1.06-3.74 1.06-2.88 0-5.32-1.93-6.19-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="currentColor" d="M5.81 14.09c-.22-.67-.35-1.39-.35-2.09s.13-1.42.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.78-.62z" />
                <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.63 2.84c.87-2.6 3.31-4.53 12-4.53z" />
              </svg>
              Continue with Google
            </Button>

            <div className="mt-8 text-center pt-4">
              <Button
                variant="link"
                onClick={onAdminClick}
                className="text-sm text-teal-600 hover:text-teal-700 font-medium hover:underline px-0"
              >
                I'm an Admin / Receptionist →
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

function AdminAuthLanding({ onSignIn, onSignUp, onGoogleSignIn, onBack, error }: { onSignIn: () => void; onSignUp: () => void; onGoogleSignIn: () => void; onBack: () => void; error?: string }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <Button
          variant="ghost"
          onClick={onBack}
          className="mb-4 flex items-center text-gray-500 hover:text-gray-900 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 mr-2" />
          Back
        </Button>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-4 p-4 bg-red-50 border border-red-200 rounded-2xl"
          >
            <p className="text-sm text-red-700">{error}</p>
          </motion.div>
        )}

        <Card className="rounded-3xl shadow-xl border-none">
          <CardHeader className="text-center space-y-2 mb-4">
            <div className="w-16 h-16 bg-gradient-to-br from-slate-700 to-slate-900 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <Shield className="w-8 h-8 text-white" />
            </div>
            <CardTitle className="text-2xl font-bold text-gray-900">Admin / Receptionist</CardTitle>
            <CardDescription className="text-gray-500">Sign in to manage your clinic</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button onClick={onSignIn} className="w-full h-14 text-lg bg-gradient-to-r from-slate-700 to-slate-900 hover:from-slate-800 hover:to-black text-white rounded-xl shadow-md">
              Sign In
            </Button>
            <Button onClick={onSignUp} variant="outline" className="w-full h-14 text-lg rounded-xl border-2 text-gray-700 hover:bg-gray-50">
              Create Account
            </Button>

            <div className="relative py-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-gray-200"></span>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2 text-gray-500">Or continue with</span>
              </div>
            </div>

            <Button onClick={onGoogleSignIn} variant="outline" className="w-full h-14 text-lg rounded-xl border-2 flex items-center justify-center gap-2 text-gray-700 hover:bg-gray-50">
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Continue with Google
            </Button>

            <div className="mt-6 text-center pt-2">
              <Button
                variant="link"
                onClick={onBack}
                className="text-sm text-gray-500 hover:text-gray-700 font-medium hover:underline px-0"
              >
                ← I&apos;m a patient
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
