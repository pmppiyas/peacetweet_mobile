import { Platform } from 'react-native';

/**
 * Exact distance from viewport bottom to the top border of MobileNav.
 * NativeWind uses `1rem = 14dp` on native (`16px` on web), so `MobileNav` (`h-14` + `border-t`)
 * measures `50dp` natively (`57px` on web) and is shifted `bottom: -2.5` on Android (~`47.5dp`).
 * Using `47` (Android) / `50` (iOS) / `57` (Web) eliminates any gap above the bottom navbar.
 */
export const BOTTOM_NAV_CLEARANCE =
  Platform.OS === 'android' ? 47 : Platform.OS === 'ios' ? 50 : 57;

const NON_PROFILE_ROOT_SEGMENTS = new Set([
  '',
  'saved',
  'messages',
  'message',
  'notifications',
  'blood',
  'friends',
  'groups',
  'group',
  'zakat',
  'points',
  'redeem',
  'purpose',
  'feedback',
  'settings',
  'login',
  'register',
  'create',
  'search',
  'explore',
  'post',
  'duas',
  'categories',
  'users',
  'terms',
  'privacy',
  'admin',
  'auth',
  'api',
]);

export function isProfilePathname(pathname: string): boolean {
  const clean = pathname.replace(/\/$/, '') || '/';
  if (clean === '/profile' || clean.startsWith('/profile/')) return true;
  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 1 && !NON_PROFILE_ROOT_SEGMENTS.has(parts[0].toLowerCase())) {
    return true;
  }
  return false;
}
