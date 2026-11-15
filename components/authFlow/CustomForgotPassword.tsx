"use client";

import { createClient } from '@/lib/supabase/client';
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, KeyRound } from 'lucide-react';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';

export default function CustomForgotPassword({
  onBack,
  asCard = false
}: {
  onBack: () => void;
  asCard?: boolean;
}) {
  const supabase = createClient();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [successfulCreation, setSuccessfulCreation] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Step 1: Request OTP
  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();

    setIsLoading(true);
    setError("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) throw error;
      setSuccessfulCreation(true);
    } catch (err: any) {
      setError(err.message || "Failed to send reset code. Check your email.");
    } finally {
      setIsLoading(false);
    }
  }

  // Step 2: Verify OTP and Reset Password
  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (code.length !== 6) {
      setError("Please enter the 6-digit code");
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'recovery'
      });

      if (verifyError) throw verifyError;

      const { error: updateError } = await supabase.auth.updateUser({
        password: password
      });

      if (updateError) throw updateError;

      router.push("/auth-callback");
    } catch (err: any) {
      setError(err.message || "Verification failed");
    } finally {
      setIsLoading(false);
    }
  }



  const formContent = (
    <div className={asCard ? "w-full max-w-sm mx-auto" : "bg-white rounded-3xl shadow-xl p-8"}>
      {/* Back button (when not embedded asCard in split layout) */}
      {!asCard && (
        <Button
          variant="link"
          type="button"
          onClick={successfulCreation ? () => setSuccessfulCreation(false) : onBack}
          className="text-xs text-teal-600 hover:text-teal-700 font-semibold px-0 h-auto mb-6 inline-flex items-center cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Back to Sign In
        </Button>
      )}

      {/* Heading / Subtext */}
      {successfulCreation ? (
        <div className="mb-6 text-center md:text-left">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-2">
            Reset password
          </h1>
          <p className="text-xs sm:text-sm text-gray-500">
            We&apos;ve sent a 6-digit verification code to <span className="font-semibold text-gray-800">{email}</span>
          </p>
        </div>
      ) : (
        <div className="mb-6 text-center md:text-left">
          <p className="text-sm text-gray-600 leading-relaxed">
            Enter your registered email address and we&apos;ll send you a 6-digit recovery code to reset your password.
          </p>
        </div>
      )}

      {!successfulCreation ? (
        <form onSubmit={handleSendCode} className="space-y-4">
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

          {error && <p className="text-xs text-red-500 text-center font-medium">{error}</p>}

          <Button
            type="submit"
            disabled={isLoading}
            className="w-full h-11 bg-teal-500 hover:bg-teal-600 text-white rounded-xl shadow-md font-medium text-sm transition-all"
          >
            {isLoading ? 'Sending code...' : 'Send Code'}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="flex justify-center mb-4">
            <InputOTP
              maxLength={6}
              value={code}
              onChange={(value) => setCode(value)}
            >
              <InputOTPGroup className="gap-2">
                <InputOTPSlot index={0} className="w-10 h-11 text-base border rounded-lg" />
                <InputOTPSlot index={1} className="w-10 h-11 text-base border rounded-lg" />
                <InputOTPSlot index={2} className="w-10 h-11 text-base border rounded-lg" />
                <InputOTPSlot index={3} className="w-10 h-11 text-base border rounded-lg" />
                <InputOTPSlot index={4} className="w-10 h-11 text-base border rounded-lg" />
                <InputOTPSlot index={5} className="w-10 h-11 text-base border rounded-lg" />
              </InputOTPGroup>
            </InputOTP>
          </div>

          <div className="space-y-3">
            {/* New Password */}
            <div className="space-y-1">
              <Label htmlFor="password" className="text-xs font-semibold text-gray-700">New Password</Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter new password"
                  className="pl-10 pr-11 h-11 rounded-xl border-teal-200/80 bg-white/90 focus:border-teal-500 text-sm shadow-sm"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-teal-600 focus:outline-none p-1 rounded-lg transition-colors z-10 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div className="space-y-1">
              <Label htmlFor="confirmPassword" className="text-xs font-semibold text-gray-700">Confirm Password</Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Confirm new password"
                  className="pl-10 pr-11 h-11 rounded-xl border-teal-200/80 bg-white/90 focus:border-teal-500 text-sm shadow-sm"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-teal-600 focus:outline-none p-1 rounded-lg transition-colors z-10 cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-red-500 text-center font-medium">{error}</p>}

          <Button
            type="submit"
            disabled={isLoading || code.length !== 6}
            className="w-full h-11 bg-gradient-to-r from-teal-500 via-teal-600 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-xl shadow-md font-medium text-sm transition-all"
          >
            {isLoading ? 'Resetting...' : 'Reset Password'}
          </Button>
        </form>
      )}
    </div>
  );

  if (asCard) {
    return formContent;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative"
      >
        {formContent}
      </motion.div>
    </div>
  );
}
