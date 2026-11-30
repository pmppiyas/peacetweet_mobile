import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';
import { useUi } from '@/providers/UiProvider';
import { parseOAuthUrl } from '@/features/auth/hooks/useGoogleAuth';
import { AppIcon } from '@/components/ui/Icon';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {}

export default function GoogleCallbackScreen() {
  const { loginWithGoogle } = useAuth();
  const { locale, theme } = useUi();
  const isDark = theme === 'dark';
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const handledRef = useRef(false);

  useEffect(() => {
    try {
      WebBrowser.maybeCompleteAuthSession();
    } catch {}

    if (
      Platform.OS !== 'web' ||
      typeof window === 'undefined' ||
      window.opener ||
      handledRef.current
    ) {
      return;
    }

    handledRef.current = true;
    const parsed = parseOAuthUrl(window.location.href);

    if (parsed.error) {
      setErrorMsg(
        parsed.errorDescription ||
          parsed.error ||
          (locale === 'bn'
            ? 'Google সাইন ইন বাতিল বা ব্যর্থ হয়েছে।'
            : 'Google sign-in was cancelled or denied.')
      );
      return;
    }

    if (!parsed.code && !parsed.accessToken && !parsed.idToken) {
      setErrorMsg(
        locale === 'bn'
          ? 'Google থেকে কোনো অনুমোদন কোড বা টোকেন পাওয়া যায়নি।'
          : 'No credentials received from Google.'
      );
      return;
    }

    const redirectUri = `${window.location.origin}/auth/google/callback`;

    loginWithGoogle({
      code: parsed.code,
      accessToken: parsed.accessToken,
      idToken: parsed.idToken,
      redirectUri,
    }).catch((err: any) => {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        (locale === 'bn'
          ? 'Google অথেনটিকেশন সম্পন্ন করা যায়নি।'
          : 'Failed to complete Google authentication.');
      setErrorMsg(Array.isArray(msg) ? msg.join(', ') : String(msg));
    });
  }, [locale, loginWithGoogle]);

  return (
    <View className="flex-1 bg-white dark:bg-[#18191a] items-center justify-center px-6">
      <View
        style={{
          borderWidth: 1,
          borderColor: isDark ? '#393a3b' : '#e4e6eb',
        }}
        className="w-full max-w-[380px] rounded-3xl bg-white dark:bg-[#242526] p-6 items-center gap-4 shadow-sm">
        {errorMsg ? (
          <>
            <View className="h-12 w-12 rounded-full bg-rose-50 dark:bg-rose-950/50 items-center justify-center">
              <AppIcon android="error" size={26} color="#e11d48" />
            </View>
            <View className="items-center gap-1.5">
              <Text className="text-[18px] font-bold text-[#1e2329] dark:text-[#e4e6eb] text-center">
                {locale === 'bn'
                  ? 'Google সাইন ইন ব্যর্থ হয়েছে'
                  : 'Google Sign-In Failed'}
              </Text>
              <Text className="text-[13.5px] leading-5 text-[#65676b] dark:text-[#b0b3b8] text-center">
                {errorMsg}
              </Text>
            </View>
            <Pressable
              onPress={() => router.replace('/login')}
              className="w-full h-11 rounded-2xl bg-[#0866FF] active:bg-[#0756d6] items-center justify-center mt-1">
              <Text className="text-[14px] font-bold text-white">
                {locale === 'bn' ? 'লগইন পেজে ফিরে যান' : 'Back to Login'}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color="#0866FF" />
            <View className="items-center gap-1">
              <Text className="text-[17px] font-bold text-[#1e2329] dark:text-[#e4e6eb] text-center">
                {locale === 'bn'
                  ? 'Google দিয়ে সাইন ইন হচ্ছে...'
                  : 'Signing in with Google...'}
              </Text>
              <Text className="text-[13px] text-[#65676b] dark:text-[#b0b3b8] text-center">
                {locale === 'bn'
                  ? 'অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন।'
                  : 'Please wait while we verify your Google account.'}
              </Text>
            </View>
          </>
        )}
      </View>
    </View>
  );
}
