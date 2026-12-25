import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { AuthProfile } from '../types';

export function mapUserToProfile(user: User, fallbackDisplayName?: string): AuthProfile {
  const metaName =
    typeof user.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name.trim()
      : '';
  const emailPrefix = user.email ? user.email.split('@')[0]?.trim() ?? '' : '';
  const displayName = metaName || fallbackDisplayName?.trim() || emailPrefix || 'Listener';

  return {
    id: user.id,
    email: user.email || '',
    displayName: displayName.slice(0, 80),
  };
}

export async function getActiveSessionProfile(): Promise<AuthProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) return null;
  return mapUserToProfile(data.session.user);
}

export async function signInWithEmail(email: string, password: string): Promise<AuthProfile> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add environment variables in .env.local.');
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    throw new Error(error.message || 'Invalid email or password.');
  }
  if (!data.user) {
    throw new Error('Sign-in succeeded but no user profile was returned.');
  }
  return mapUserToProfile(data.user);
}

export interface SignUpResult {
  profile: AuthProfile | null;
  needsEmailConfirmation: boolean;
}

export async function signUpWithEmail(
  displayName: string,
  email: string,
  password: string,
): Promise<SignUpResult> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add environment variables in .env.local.');
  }
  const cleanName = displayName.trim();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { display_name: cleanName },
    },
  });
  if (error) {
    throw new Error(error.message || 'Could not create account.');
  }
  if (!data.session || !data.user) {
    return {
      profile: null,
      needsEmailConfirmation: true,
    };
  }
  return {
    profile: mapUserToProfile(data.user, cleanName),
    needsEmailConfirmation: false,
  };
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message || 'Could not sign out.');
  }
}
