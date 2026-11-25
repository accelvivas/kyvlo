import { expiredView, VaultError } from '../db/vaultSecrets';

type Capabilities = {
  platform: string;
  androidApi: number;
  hardware: boolean;
  enrolled: 'none' | 'credential' | 'weak' | 'strong';
};

export function vaultAuthenticationPolicy({ platform, androidApi, hardware, enrolled }: Capabilities) {
  const allowDeviceFallback = platform === 'ios' || (platform === 'android' && androidApi >= 30);
  const strongBiometrics = hardware && enrolled === 'strong';
  if ((platform !== 'android' && platform !== 'ios') || enrolled === 'none' ||
      (!allowDeviceFallback && !strongBiometrics)) {
    throw new VaultError('authentication_unavailable',
      'Set up a supported device lock or strong biometric in your device settings to unlock this QR.');
  }
  return { allowDeviceFallback };
}

export async function confirmVaultAuthentication(
  signal: AbortSignal,
  capabilities: () => Promise<Capabilities>,
  prompt: (allowDeviceFallback: boolean) => Promise<{ success: true } | { success: false; error: string }>,
) {
  if (signal.aborted) throw expiredView();
  const { allowDeviceFallback } = vaultAuthenticationPolicy(await capabilities());
  if (signal.aborted) throw expiredView();
  const result = await prompt(allowDeviceFallback);
  if (signal.aborted) throw expiredView();
  if (result.success) return true;
  if (['user_cancel', 'app_cancel', 'system_cancel', 'user_fallback'].includes(result.error)) {
    throw new VaultError('authentication_cancelled', 'Authentication was cancelled. The code is still locked.');
  }
  if (['not_enrolled', 'not_available', 'passcode_not_set', 'missing_usage_description'].includes(result.error)) {
    throw new VaultError('authentication_unavailable', 'Device authentication is unavailable. This code remains locked.');
  }
  return false;
}
