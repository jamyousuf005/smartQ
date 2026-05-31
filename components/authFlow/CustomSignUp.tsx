"use client";

import { useSignUp, useSignIn, useUser } from "@clerk/nextjs";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { User, Mail, Lock, Eye, EyeOff, ArrowLeft, Check, X } from 'lucide-react';
import CustomVerify from "@/components/authFlow/CustomVerify";

// Password requirements checker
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
  const { isLoaded: isSignUpLoaded, signUp, setActive } = useSignUp();
  const { isLoaded: isSignInLoaded, signIn } = useSignIn();
  const { isLoaded: isUserLoaded, isSignedIn } = useUser();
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
  const router = useRouter();

  const { requirements, strength } = checkPasswordStrength(password);
  const allRequirementsMet = strength === requirements.length;

  useEffect(() => {
    if (isUserLoaded && isSignedIn) {
      router.push('/auth-callback');
    }
  }, [isUserLoaded, isSignedIn, router]);

  if (!isSignUpLoaded || !isUserLoaded) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isSignUpLoaded || !signUp) return;

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setIsLoading(true);
    setError("");

    const [firstName, ...lastNameParts] = name.split(" ");
    const lastName = lastNameParts.join(" ") || undefined;

    try {
      await signUp.create({
        emailAddress: email,
        password,
        firstName,
        lastName,
      });

      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      setPendingVerification(true);
    } catch (err: any) {
      setError(err.errors[0]?.message || "Failed to sign up");
    } finally {
      setIsLoading(false);
    }
  }

  async function onPressVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!isSignUpLoaded || !signUp || !setActive) return;

    setIsLoading(true);
    setError("");

    try {
      console.log('[VERIFY] Attempting verification with code:', code);
      
      const completeSignUp = await signUp.attemptEmailAddressVerification({
        code,
      });
      
      console.log('[VERIFY] Verification response:', completeSignUp);
      
      if (completeSignUp.status === "complete") {
        console.log('[VERIFY] Verification complete, setting active session');
        await setActive({ session: completeSignUp.createdSessionId });
        router.push("/auth-callback");
      } else if (completeSignUp.status === "missing_requirements") {
        console.log('[VERIFY] Status: missing_requirements.');
        console.log('[VERIFY] Full response:', JSON.stringify(completeSignUp));
        
        const missing = completeSignUp.missingFields?.join(', ') || 'none';
        const unverified = completeSignUp.unverifiedFields?.join(', ') || 'none';
        
        setError(`Setup incomplete. Missing: ${missing}. Unverified: ${unverified}. If missing is 'none', it might be a bot protection issue.`);
      } else {
        console.log('[VERIFY] Verification incomplete. Status:', completeSignUp.status);
        setError(`Verification failed. Please check the code and try again.`);
      }
    } catch (err: any) {
      console.error('[VERIFY] Verification error:', err);
      const clerkError = err.errors?.[0];
      if (clerkError) {
        console.error('[VERIFY] Clerk error:', clerkError);
        setError(clerkError.message || clerkError.longMessage || "Verification failed");
      } else {
        setError(err.message || "Verification failed. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  }

  const signInWithGoogle = () => {
    if (!isSignInLoaded || !signIn) return;
    signIn.authenticateWithRedirect({
      strategy: "oauth_google",
      redirectUrl: "/sso-callback",
      redirectUrlComplete: "/auth-callback",
    });
  };

  return (
    <>
      {/* Verification overlay - shown on top when pending */}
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

      {/* Sign-up form - kept mounted but hidden during verification so clerk-captcha stays in DOM */}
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

            {/* Heading */}
            <div className="text-center mb-8">
              <h1 className="text-3xl text-gray-900 mb-2">
                Create your account
              </h1>
              <p className="text-gray-600">
                Join ClinicQ to get started
              </p>
            </div>

            {/* Form */}
            <div className="bg-white rounded-3xl shadow-xl p-8">
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Full Name */}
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

                {/* Email */}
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

                {/* Password */}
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
                  
                  {/* Password Strength Indicator */}
                  {password.length > 0 && (
                    <div className="mt-2">
                      <div className="flex gap-1 h-1.5 mb-2">
                        {[1, 2, 3, 4, 5].map((level) => (
                          <div
                            key={level}
                            className={`flex-1 rounded-full transition-colors ${
                              strength >= level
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
                      <p className={`text-xs ${
                        strength <= 2 ? 'text-red-600' : strength <= 3 ? 'text-yellow-600' : 'text-green-600'
                      }`}>
                        {strength <= 2 ? 'Weak' : strength <= 3 ? 'Fair' : strength <= 4 ? 'Good' : 'Strong'}
                      </p>
                    </div>
                  )}
                  
                  {/* Password Requirements */}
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

                {/* Confirm Password */}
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
                    {error.includes('breached') && (
                      <p className="text-xs text-red-500 mt-1 text-center">
                        This password has been found in data breaches. Please use a unique password you've never used before.
                      </p>
                    )}
                  </div>
                )}
                <div id="clerk-captcha" />

                {/* Submit button */}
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

              {/* Divider */}
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200" />
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-white text-gray-500">or</span>
                </div>
              </div>

              {/* Google Sign-In */}
              <Button
                type="button"
                onClick={signInWithGoogle}
                variant="outline"
                className="w-full h-12 border-2"
              >
                <svg className="w-5 h-5 mr-3" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                Continue with Google
              </Button>

              {/* Sign in link */}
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
