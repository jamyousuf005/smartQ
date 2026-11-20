"use client";

import { createClient } from "@/lib/supabase/client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Lock, Eye, EyeOff, ArrowLeft } from 'lucide-react';
import GoogleAuthButton from "@/components/authFlow/GoogleAuthButton";
import { Skeleton } from '@/components/ui/skeleton';

export default function CustomSignIn({
  onSignUpClick,
  onForgotPasswordClick,
  onBack,
  asCard = false
}: {
  onSignUpClick?: () => void;
  onForgotPasswordClick?: () => void;
  onBack?: () => void;
  asCard?: boolean;
}) {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let isActive = true;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!isActive) return;
      if (user) router.replace('/auth-callback');
      else setIsCheckingSession(false);
    }).catch(() => {
      if (isActive) setIsCheckingSession(false);
    });
    return () => { isActive = false; };
  }, [router, supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError(error.message || String(error));
      } else if (data.session) {
        router.push("/auth-callback");
      } else {
        setError("Please verify your email address before signing in.");
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      setError(errorMsg || "Failed to sign in");
    } finally {
      setIsLoading(false);
    }
  }


  const formBody = (
    <div className={asCard ? "w-full max-w-sm mx-auto" : "bg-white rounded-3xl shadow-xl p-8 relative"}>
      {/* Heading if embedded asCard */}
      {asCard && (
        <div className="mb-6 text-center md:text-left">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-2">
            Welcome back
          </h1>
          <p className="text-sm text-gray-500">
            Sign in to manage your clinic queue.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {/* Email */}
        <div className="space-y-1">
          <Label htmlFor="email" className="text-xs font-semibold text-gray-700">Email Address</Label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              id="email"
              type="email"
              placeholder="Enter your email"
              className="pl-10 h-11 rounded-xl border-teal-200/80 bg-white/90 focus:border-teal-500 text-sm shadow-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Password */}
        <div className="space-y-1">
          <Label htmlFor="password" className="text-xs font-semibold text-gray-700">Password</Label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              className="pl-10 pr-11 h-11 rounded-xl border-teal-200/80 bg-white/90 focus:border-teal-500 text-sm shadow-sm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-teal-600 focus:outline-none p-1 rounded-lg transition-colors z-10 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Forgot password */}
        <div className="flex justify-end pt-0.5">
          <Button
            variant="link"
            type="button"
            onClick={onForgotPasswordClick}
            className="text-xs text-teal-600 hover:text-teal-700 font-medium px-0 h-auto"
          >
            Forgot password?
          </Button>
        </div>

        {error && <p className="text-xs text-red-500 text-center font-medium">{error}</p>}

        {/* Submit button */}
        <Button
          type="submit"
          disabled={isLoading}
          className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-600 text-white font-semibold shadow-lg shadow-teal-500/20 active:scale-[0.99] transition-all mt-1"
        >
          {isLoading ? 'Signing in...' : 'Sign In'}
        </Button>
      </form>

      {/* Divider */}
      <div className="relative my-4">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-teal-200/60" />
        </div>
        <div className="relative flex justify-center text-xs tracking-wider uppercase font-semibold">
          <span className="px-3 bg-teal-50/60 text-teal-700/60 backdrop-blur-sm rounded-full">or continue with</span>
        </div>
      </div>

      {/* Google Sign-In */}
      <GoogleAuthButton onClick={() => localStorage.setItem('selectedRole', 'admin')} className="h-11 rounded-xl border-teal-200/80 bg-white/90 hover:bg-white text-slate-700 shadow-sm" />

      {/* Sign up link */}
      <p className="text-center text-xs text-gray-600 mt-4">
        Don&apos;t have an account?{' '}
        <Button
          variant="link"
          type="button"
          onClick={onSignUpClick}
          className="text-teal-600 hover:text-teal-700 font-semibold px-1 h-auto text-xs"
        >
          Create Account
        </Button>
      </p>
    </div>
  );

  const signInSkeleton = (
    <div className={asCard ? 'w-full max-w-sm mx-auto space-y-6' : 'bg-white rounded-3xl shadow-xl p-8 relative space-y-6'} aria-label="Loading sign-in form" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
      <Skeleton className="h-4 w-28 ml-auto" />
      <Skeleton className="h-11 w-full rounded-xl" />
      <Skeleton className="h-11 w-full rounded-xl" />
      <Skeleton className="h-4 w-48 mx-auto" />
    </div>
  );

  if (asCard) {
    return isCheckingSession ? signInSkeleton : formBody;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative"
      >
        {onBack && (
          <Button
            variant="ghost"
            onClick={onBack}
            className="absolute -top-12 left-0 flex items-center text-gray-500 hover:text-gray-900 transition-colors"
          >
            <ArrowLeft className="w-5 h-5 mr-2" />
            Back
          </Button>
        )}

        {/* Heading */}
        <div className="text-center mb-8">
          <h1 className="text-3xl text-gray-900 mb-2">
            Welcome back
          </h1>
          <p className="text-gray-600">
            Sign in to your account
          </p>
        </div>

        {isCheckingSession ? signInSkeleton : formBody}
      </motion.div>
    </div>
  );
}
