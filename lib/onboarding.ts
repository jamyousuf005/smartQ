export const ONBOARDING_COMPLETE_KEY = 'clinicq:onboarding-complete';

export function markOnboardingComplete() {
  localStorage.setItem(ONBOARDING_COMPLETE_KEY, 'true');
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `clinicq_onboarding_complete=true; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
