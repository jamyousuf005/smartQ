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

export default function CustomSignUp({ onSignInClick, onBack }: { onSignInClick?: () => void; onBack?: () => void }) {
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
  const [role, setRole] = useState('patient');
  const router = useRouter();

  const { requirements, strength } = checkPasswordStrength(password);
  const allRequirementsMet = strength === requirements.length;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setRole(localStorage.getItem('selectedRole') || 'patient');
    }
    
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        router.push('/auth-callback');
      }
    });
  }, [router, supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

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
          // Trigger resend to guarantee OTP delivery if email confirmation is required
          await supabase.auth.resend({
            type: 'signup',
            email: email,
          });
          setPendingVerification(true);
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
          onChangeEmail={() => setPendingVerification(false)}
        />
      )}

      <div className={pendingVerification ? 'fixed invisible pointer-events-none' : ''}>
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

            <div className="bg-white rounded-3xl shadow-xl p-8">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <Input
                      id="name"
                      type="text"
                      placeholder="Enter your full name"
                      className="pl-10 h-12"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="Enter your email"
                      className="pl-10 h-12"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Create a password"
                      className="pl-10 pr-10 h-12"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setShowRequirements(true);
                      }}
                      onFocus={() => setShowRequirements(true)}
                      required
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </Button>
                  </div>

                  {password.length > 0 && (
                    <div className="mt-2">
                      <div className="flex gap-1 h-1.5 mb-2">
                        {[1, 2, 3, 4, 5].map((level) => (
                          <div
                            key={level}
                            className={`flex-1 rounded-full transition-colors ${strength >= level
                                ? strength <= 2
                                  ? 'bg-red-500'
                                  : strength <= 3
                                    ? 'bg-yellow-500'
                                    : 'bg-green-500'
                                : 'bg-gray-200'
                              }`}
                          />
                        ))}
                      </div>
                      <p className={`text-xs ${strength <= 2 ? 'text-red-600' : strength <= 3 ? 'text-yellow-600' : 'text-green-600'
                        }`}>
                        {strength <= 2 ? 'Weak' : strength <= 3 ? 'Fair' : strength <= 4 ? 'Good' : 'Strong'}
                      </p>
                    </div>
                  )}

                  {showRequirements && (
                    <div className="mt-2 p-3 bg-gray-50 rounded-lg space-y-1.5">
                      <p className="text-xs font-medium text-gray-600 mb-2">Password must have:</p>
                      {requirements.map((req, index) => (
                        <div key={index} className="flex items-center gap-2 text-xs">
                          {req.met ? (
                            <Check className="w-3.5 h-3.5 text-green-500" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-gray-400" />
                          )}
                          <span className={req.met ? 'text-green-700' : 'text-gray-500'}>
                            {req.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Confirm your password"
                      className="pl-10 pr-10 h-12"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </Button>
                  </div>
                </div>

                {error && !pendingVerification && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                    <p className="text-sm text-red-600 text-center">{error}</p>
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={isLoading || !allRequirementsMet}
                  className="w-full h-12 bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? 'Creating account...' : 'Sign Up'}
                </Button>

                {!allRequirementsMet && password.length > 0 && (
                  <p className="text-xs text-gray-500 text-center">
                    Please meet all password requirements to continue
                  </p>
                )}
              </form>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200" />
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-white text-gray-500">or</span>
                </div>
              </div>

              <GoogleAuthButton />

              <p className="text-center text-sm text-gray-600 mt-6">
                Already have an account?{' '}
                <Button
                  variant="link"
                  type="button"
                  onClick={onSignInClick}
                  className="text-teal-600 hover:text-teal-700 font-medium px-1 h-auto"
                >
                  Sign In
                </Button>
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </>
  );
}
