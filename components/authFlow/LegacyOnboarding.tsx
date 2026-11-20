'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, ArrowRight, Smile, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { markOnboardingComplete } from '@/lib/onboarding';

// Types
type FlowStep = 'splash' | 'slides' | 'name-entry' | 'hello';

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

  // Handle redirect if already signed in
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace('/auth-callback');
    }
  }, [isLoaded, isSignedIn, router]);

  if (!isLoaded || isSignedIn) {
    return (
      <LoadingScreen
        category="ClinicQ Portal"
        headline={isSignedIn ? "Resuming Your Active Session..." : "Connecting to ClinicQ..."}
        subtext={isSignedIn ? "Routing you directly to your clinic dashboard." : "Initializing secure connection."}
        progress={isSignedIn ? 85 : 45}
        step={isSignedIn ? "Step 2 of 2: Directing to Dashboard" : "Step 1 of 2: Session Handshake"}
      />
    );
  }

  // Render current step
  switch (step) {
    case 'splash':
      return <SplashScreen onGetStarted={() => setStep('slides')} onSkipTour={() => setStep('name-entry')} />;
    case 'slides':
      return <OnboardingSlides onComplete={() => setStep('name-entry')} onBackToWelcome={() => setStep('splash')} />;
    case 'name-entry':
      return <InteractiveNameEntry onBack={() => setStep('slides')} onSkip={() => { markOnboardingComplete(); router.replace('/'); }} onContinue={(name) => { setUserName(name); setStep('hello'); }} />;
    case 'hello':
      return <PersonalizedHello name={userName} onBack={() => setStep('name-entry')} />;
    default:
      return <SplashScreen onGetStarted={() => setStep('slides')} onSkipTour={() => setStep('name-entry')} />;
  }
}

// ----------------------------------------------------------------------
// Sub-components
// ----------------------------------------------------------------------

function OnboardingLayout({ children, progress, stepLabel, headerAction, footer }: { children: React.ReactNode; progress: number; stepLabel: string; headerAction?: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="min-h-[100svh] bg-white px-5 py-3 text-slate-950 sm:px-10 lg:px-14">
      <header className="mx-auto flex w-full max-w-[1600px] items-center justify-between">
        <Image src="/clinicq-logo.png" alt="ClinicQ - Your health our priority" width={210} height={150} priority className="h-[76px] w-[108px] object-contain sm:h-[92px] sm:w-[130px]" />
        {headerAction}
      </header>
      <div className="mx-auto w-full max-w-[1500px]">
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${progress}%` }} /></div>
        <p className="mt-2 text-right text-xs text-slate-500">{stepLabel}</p>
      </div>
      {children}
      {footer}
    </main>
  );
}

function SplashScreen({ onGetStarted, onSkipTour }: { onGetStarted: () => void; onSkipTour: () => void }) {
  const footer = (
    <footer className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-[1600px] justify-end bg-white/95 px-5 py-4 backdrop-blur sm:px-10 lg:px-14">
      <Button onClick={onGetStarted} className="h-12 rounded-xl bg-teal-600 px-7 text-base font-semibold text-white hover:bg-teal-700">Next <ArrowRight className="ml-2 h-4 w-4" /></Button>
    </footer>
  );
  return (
    <OnboardingLayout progress={100 / 3} stepLabel="1 of 3" headerAction={<Button variant="ghost" onClick={onSkipTour} className="h-11 rounded-lg px-3 text-sm font-medium text-blue-500 hover:bg-blue-50 sm:text-base">Skip tour</Button>} footer={footer}>
      <div className="mx-auto grid h-[calc(100svh-190px)] max-w-[1500px] grid-cols-1 items-center gap-2 overflow-hidden pb-20 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="order-2 mx-auto flex h-full w-full max-w-[820px] items-center lg:order-1">
          <AnimatePresence mode="wait">
            <motion.div key="splash-image" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="w-full">
              <Image src="/splash1.webp" alt="Clinic doctor presenting a live queue and visit statistics" width={1000} height={755} sizes="(max-width: 639px) calc(100vw - 2.5rem), (max-width: 1023px) calc(100vw - 5rem), min(42vw, 820px)" priority className="max-h-full h-auto w-full object-contain" />
            </motion.div>
          </AnimatePresence>
        </div>
        <motion.section key="splash-copy" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="order-1 mx-auto w-full max-w-[600px] text-center lg:order-2 lg:pl-7 lg:text-left">
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.16em] text-teal-700">ClinicQ for care teams</p>
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl xl:text-6xl">A calmer clinic.<br />A clearer day.</h1>
          <p className="mt-6 text-lg leading-8 text-slate-700 sm:text-xl">Keep the waiting room informed and review patients served, average wait, and completed visits.</p>
        </motion.section>
      </div>
    </OnboardingLayout>
  );
}
const slides = [
  { id: 1, image: '/clinicq-doctor-availability.webp', alt: 'Doctor availability dashboard showing room status and daily patient load', title: 'Know who is ready to consult.', description: 'See room assignments and daily patient load. Update doctor availability as the day changes.' },
  { id: 2, image: '/clinicq-queue-management.webp', alt: 'Doctor queue dashboard showing patients waiting and a call next control', title: 'Keep every queue moving.', description: 'Call the next patient, update visit status, and prioritize urgent arrivals across doctor queues.' },
];

function OnboardingSlides({ onComplete, onBackToWelcome }: { onComplete: () => void; onBackToWelcome: () => void }) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const isLastSlide = currentSlide === slides.length - 1;
  const goBack = () => currentSlide === 0 ? onBackToWelcome() : setCurrentSlide(currentSlide - 1);
  const footer = (
    <footer className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-[1600px] items-center justify-between bg-white/95 px-5 py-4 backdrop-blur sm:px-10 lg:px-14">
      <Button variant="outline" onClick={goBack} className="h-12 rounded-xl border-blue-200 px-6 text-base text-slate-900 hover:bg-blue-50"><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      <Button onClick={() => isLastSlide ? onComplete() : setCurrentSlide(currentSlide + 1)} className="h-12 rounded-xl bg-teal-600 px-7 text-base font-semibold text-white hover:bg-teal-700">{isLastSlide ? 'Continue' : 'Next'} <ArrowRight className="ml-2 h-4 w-4" /></Button>
    </footer>
  );
  return (
    <OnboardingLayout progress={((currentSlide + 2) / 3) * 100} stepLabel={`${currentSlide + 2} of 3`} headerAction={<Button variant="ghost" onClick={onComplete} className="h-11 rounded-lg px-3 text-sm font-medium text-blue-500 hover:bg-blue-50 sm:text-base">Skip tour</Button>} footer={footer}>
      <div className="mx-auto grid min-h-[calc(100svh-190px)] max-w-[1500px] grid-cols-1 items-center gap-2 pb-20 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="order-2 mx-auto w-full max-w-[820px] lg:order-1">
          <AnimatePresence mode="wait">
            <motion.div key={currentSlide} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="w-full">
              <Image src={slides[currentSlide].image} alt={slides[currentSlide].alt} width={1140} height={695} sizes="(max-width: 639px) calc(100vw - 2.5rem), (max-width: 1023px) calc(100vw - 5rem), min(42vw, 820px)" priority className="max-h-[calc(100svh-260px)] h-auto w-full object-contain" />
            </motion.div>
          </AnimatePresence>
        </div>
        <motion.section key={`copy-${currentSlide}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="order-1 mx-auto w-full max-w-xl text-center lg:order-2 lg:text-left">
          <h1 className="text-3xl font-bold leading-[1.08] tracking-tight sm:text-4xl xl:text-5xl">{slides[currentSlide].title}</h1>
          <p className="mt-5 text-base leading-7 text-slate-700 sm:text-lg">{slides[currentSlide].description}</p>
        </motion.section>
      </div>
    </OnboardingLayout>
  );
}
function InteractiveNameEntry({ onContinue, onBack, onSkip }: { onContinue: (name: string) => void; onBack: () => void; onSkip: () => void }) {
  const [name, setName] = useState('');
  const continueWithName = () => {
    onContinue(name.trim() || 'there');
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    continueWithName();
  };
  const footer = (
    <footer className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-[1600px] items-center justify-between bg-white/95 px-5 py-4 backdrop-blur sm:px-10 lg:px-14">
      <Button variant="outline" onClick={onBack} className="h-12 rounded-xl border-blue-200 px-6 text-base text-slate-900 hover:bg-blue-50"><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      <Button onClick={continueWithName} className="h-12 rounded-xl bg-teal-600 px-7 text-base font-semibold text-white hover:bg-teal-700">Next <ArrowRight className="ml-2 h-4 w-4" /></Button>
    </footer>
  );
  return (
    <OnboardingLayout progress={100} stepLabel="3 of 3" headerAction={<Button variant="ghost" onClick={onSkip} className="h-11 rounded-lg px-3 text-sm font-medium text-blue-500 hover:bg-blue-50 sm:text-base">Skip</Button>} footer={footer}>
      <div className="mx-auto grid h-[calc(100svh-190px)] max-w-[1500px] grid-cols-1 items-center gap-2 overflow-hidden pb-20 pt-2 lg:grid-cols-[0.85fr_1.15fr]">
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="order-1 mx-auto w-full max-w-[560px] text-center lg:pl-3 lg:text-left">
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl xl:text-6xl">What should we<br className="hidden sm:block" /> call you?</h1>
          <p className="mt-5 text-lg leading-8 text-slate-700 sm:text-xl">Let’s make your ClinicQ workspace feel a little more personal.</p>
          <form onSubmit={handleSubmit} className="mt-8 text-left">
            <label htmlFor="welcome-name" className="mb-2 block text-lg font-semibold text-slate-900">Your name</label>
            <Input id="welcome-name" type="text" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} className="h-16 rounded-xl border-2 border-teal-600 bg-white px-5 text-2xl shadow-sm focus-visible:ring-teal-700" autoFocus maxLength={60} required />
            <p className="mt-3 text-base text-slate-600">We’ll use this to personalize your experience.</p>
          </form>
        </motion.section>
        <div className="order-2 mx-auto flex h-full w-full max-w-[820px] items-center justify-center lg:order-2">
        <AnimatePresence mode="wait"><motion.div key="name-entry-image" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="w-full"><Image src="/clinicq-name-entry-illustration.webp" alt="Clinic doctor writing at a desk beside a laptop" width={990} height={825} sizes="(max-width: 639px) calc(100vw - 2.5rem), (max-width: 1023px) calc(100vw - 5rem), min(42vw, 820px)" priority className="max-h-[calc(100svh-260px)] h-auto w-full object-contain" /></motion.div></AnimatePresence>
        </div>
      </div>
    </OnboardingLayout>
  );
}
function PersonalizedHello({ name, onBack }: { name: string; onBack: () => void }) {
  const router = useRouter();
  const continueToApp = () => {
    markOnboardingComplete();
    router.replace('/');
  };

  return (
    <main className="h-[100svh] overflow-hidden bg-white text-slate-950">
      <header className="mx-auto flex w-full max-w-[1600px] items-center justify-between px-5 py-3 sm:px-10 lg:px-14">
        <Image src="/clinicq-logo.png" alt="ClinicQ - Your health our priority" width={210} height={150} priority className="h-[76px] w-[108px] object-contain sm:h-[92px] sm:w-[130px]" />
        <Button variant="ghost" onClick={continueToApp} className="h-11 rounded-lg px-3 text-sm font-medium text-blue-500 hover:bg-blue-50 sm:text-base">Skip</Button>
      </header>
      <div className="mx-auto grid h-[calc(100svh-168px)] max-w-[1600px] grid-cols-1 grid-rows-[1fr_auto] items-center gap-2 overflow-hidden px-5 sm:px-10 lg:grid-cols-[1.1fr_0.9fr] lg:grid-rows-1 lg:gap-4 lg:px-14 lg:pb-20">
        <motion.div initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="order-2 mx-auto flex w-full max-w-[800px] items-center lg:order-1">
          <Image src="/wellcome_with_name.webp" alt="ClinicQ receptionist waving a welcome" width={1020} height={805} sizes="(max-width: 639px) calc(100vw - 2.5rem), (max-width: 1023px) calc(100vw - 5rem), min(50vw, 800px)" priority className="h-auto max-h-[22svh] w-full object-contain lg:max-h-[72svh]" />
        </motion.div>
        <motion.section initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="order-1 mx-auto w-full max-w-[600px] text-center lg:order-2 lg:pl-7 lg:text-left">
          <h1 className="text-4xl font-bold leading-[1.05] tracking-tight text-slate-950 sm:text-6xl xl:text-7xl">Hello,<br /><span className="text-teal-700">{name || 'there'}!</span></h1>
          <p className="mt-3 text-lg font-semibold leading-7 text-slate-700 sm:mt-6 sm:text-2xl sm:leading-8">Welcome to ClinicQ. Your front desk, beautifully organized.</p>
          <p className="mt-2 text-base leading-6 text-slate-600 sm:mt-5 sm:text-xl sm:leading-8">Let’s get your day started.</p>
          <Button onClick={continueToApp} className="mt-4 h-14 w-full rounded-xl bg-teal-600 px-8 text-lg font-semibold text-white hover:bg-teal-700 sm:mt-8 sm:h-16 sm:w-auto sm:min-w-[260px] sm:text-xl">Let’s go <ArrowRight className="ml-3 h-6 w-6" /></Button>
        </motion.section>
      </div>
      <footer className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-[1600px] px-5 py-4 sm:px-10 lg:px-14">
        <Button variant="outline" onClick={onBack} className="h-12 rounded-xl border-blue-200 px-6 text-base text-slate-900 hover:bg-blue-50"><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </footer>
    </main>
  );
}
