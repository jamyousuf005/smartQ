"use client";

import { createClient } from "@/lib/supabase/client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { User, Mail, Lock, Eye, EyeOff, ArrowLeft, Check, X } from 'lucide-react';
import CustomVerify from "@/components/authFlow/CustomVerify";
import GoogleAuthButton from "@/components/authFlow/GoogleAuthButton";

function checkPasswordStrength(password: string) {
  const requirements = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { label: 'One number', met: /\d/.test(password) },
    { label: 'One special character (!@#$%^&*)', met: /[!@#$%^&*(),.?":{}|<>]/.test(password) },
  ];
  const strength = requirements.filter(r => r.met).length;
  return { requirements, strength };
}

export default function CustomSignUp({
  onSignInClick,
  onBack,
  asCard = false,
  onPendingVerificationChange,
}: {
  onSignInClick?: () => void;
  onBack?: () => void;
  asCard?: boolean;
  onPendingVerificationChange?: (pending: boolean, changeEmailHandler: () => void) => void;
}) {
  const supabase = createClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showRequirements, setShowRequirements] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [role, setRole] = useState('admin');
  const router = useRouter();

  const { requirements, strength } = checkPasswordStrength(password);
  const allRequirementsMet = strength === requirements.length;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      // Force admin role for web app signups
      localStorage.setItem('selectedRole', 'admin');
      setRole('admin');
    }

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        router.push('/auth-callback');
      }
    });
  }, [router, supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (password.length < 8) {
      setError("Password must be at least 8 characters long");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name: name,
            role: role
          }
        }
      });

      if (error) {
        setError(error.message || String(error));
      } else {
        if (data?.user && data?.user?.identities && data?.user?.identities.length === 0) {
          setError("An account with this email already exists. Please sign in instead.");
        } else if (data.session) {
          // Email confirmation is disabled, logged in immediately
          router.push("/auth-callback");
        } else {
          setPendingVerification(true);
          if (onPendingVerificationChange) {
            onPendingVerificationChange(true, () => {
              setPendingVerification(false);
              if (onPendingVerificationChange) onPendingVerificationChange(false, () => {});
              if (typeof window !== 'undefined') {
                window.history.pushState({ step: 'sign-up' }, '', '/?step=sign-up');
              }
            });
          }
          if (typeof window !== 'undefined') {
            window.history.pushState({ step: 'verify' }, '', '/?step=verify');
          }
        }
      }
    } catch (err: any) {
      const errorMsg = err instanceof Error ? err.toString() : (typeof err === 'object' ? JSON.stringify(err) : String(err));
      setError(err?.message || errorMsg || "Failed to sign up");
    } finally {
      setIsLoading(false);
    }
  }

  async function onPressVerify(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      let { data, error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: code.trim(),
        type: 'signup'
      });

      // Fallback check for 'email' type if 'signup' type returns an error
      if (verifyError) {
        const fallback = await supabase.auth.verifyOtp({
          email,
          token: code.trim(),
          type: 'email'
        });
        data = fallback.data;
        verifyError = fallback.error;
      }

      if (verifyError) {
        setError(verifyError.message || "Invalid verification code");
      } else if (data?.session || data?.user) {
        router.push("/auth-callback");
      }
    } catch (err: any) {
      setError(err.message || "Verification failed");
    } finally {
      setIsLoading(false);
    }
  }


  const formContent = (
    <div className={asCard ? "w-full max-w-sm mx-auto" : "bg-white rounded-3xl shadow-xl p-8"}>
      {asCard && (
        <div className="mb-3 text-center md:text-left">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-1">
            Create account
          </h1>
          <p className="text-xs sm:text-sm text-gray-500">
            Register to manage your clinic queue and staff.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="space-y-0.5">
          <Label htmlFor="name" className="text-xs font-semibold text-gray-700">Full Name</Label>
          <div className="relative">
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              id="name"
              type="text"
              placeholder="Enter your full name"
              className="pl-10 h-11 rounded-xl border-teal-200/80 bg-white/90 focus:border-teal-500 text-sm shadow-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="space-y-0.5">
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

        <div className="space-y-0.5">
          <Label htmlFor="password" className="text-xs font-semibold text-gray-700">Password</Label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Create a password"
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

        <div className="space-y-0.5">
          <Label htmlFor="confirmPassword" className="text-xs font-semibold text-gray-700">Confirm Password</Label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="Confirm your password"
              className="pl-10 pr-11 h-11 rounded-xl border-teal-200/80 bg-white/90 focus:border-teal-500 text-sm shadow-sm"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-teal-600 focus:outline-none p-1 rounded-lg transition-colors z-10 cursor-pointer"
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && !pendingVerification && (
          <div className="p-1.5 bg-red-50 border border-red-200 rounded-xl">
            <p className="text-xs text-red-600 text-center font-medium">{error}</p>
          </div>
        )}

        <Button
          type="submit"
          disabled={isLoading}
          className="w-full h-11 rounded-xl bg-teal-500  hover:bg-teal-600 text-white font-semibold shadow-lg shadow-teal-500/20 active:scale-[0.99] transition-all mt-1"
        >
          {isLoading ? 'Creating account...' : 'Create Account'}
        </Button>
      </form>

      <div className="relative my-3">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-teal-200/60" />
        </div>
        <div className="relative flex justify-center text-xs tracking-wider uppercase font-semibold">
          <span className="px-3 bg-teal-50/60 text-teal-700/60 backdrop-blur-sm rounded-full">or continue with</span>
        </div>
      </div>

      <GoogleAuthButton onClick={() => localStorage.setItem('selectedRole', 'admin')} className="h-11 rounded-xl border-teal-200/80 bg-white/90 hover:bg-white text-slate-700 shadow-sm" />

      <p className="text-center text-xs text-gray-600 mt-3">
        Already have an account?{' '}
        <Button
          variant="link"
          type="button"
          onClick={onSignInClick}
          className="text-teal-600 hover:text-teal-700 font-semibold px-1 h-auto text-xs"
        >
          Sign In
        </Button>
      </p>
    </div>
  );

  return (
    <>
      {pendingVerification && (
        <CustomVerify
          email={email}
          code={code}
          setCode={setCode}
          onVerify={onPressVerify}
          error={error}
          loading={isLoading}
          onChangeEmail={() => {
            setPendingVerification(false);
            if (onPendingVerificationChange) {
              onPendingVerificationChange(false, () => {});
            }
            if (typeof window !== 'undefined') {
              window.history.pushState({ step: 'sign-up' }, '', '/?step=sign-up');
            }
          }}
          asCard={asCard}
        />
      )}

      <div className={pendingVerification ? 'fixed invisible pointer-events-none' : ''}>
        {asCard ? (
          formContent
        ) : (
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
                  className="mb-3 flex items-center text-gray-500 hover:text-gray-900 transition-colors"
                >
                  <ArrowLeft className="w-5 h-5 mr-2" />
                  Back
                </Button>
              )}

              <div className="text-center mb-8">
                <h1 className="text-3xl text-gray-900 mb-2">
                  {role === 'admin' ? 'Create Admin Account' : 'Create your account'}
                </h1>
                <p className="text-gray-600">
                  {role === 'admin' ? 'Register your clinic or staff account' : 'Join ClinicQ to get started'}
                </p>
              </div>

              {formContent}
            </motion.div>
          </div>
        )}
      </div>
    </>
  );
}
