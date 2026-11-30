import { useState, useCallback } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as Crypto from 'expo-crypto';
import { useAuth } from '@/providers/AuthProvider';
import { envConfig, getValidatedGoogleClientId } from '@/config/env.config';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Gracefully continue if running in an environment without WebBrowser native bindings
}

/**
 * Safely generate a cryptographically random UUID / nonce without requiring native ExpoCrypto
 */
function generateNonce(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    try {
      return globalThis.crypto.randomUUID();
    } catch {
      // fallback below
    }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Safely parse redirect URL parameters from both hash fragments (#) and query strings (?)
 */
export function parseOAuthUrl(urlString: string) {
  let search = '';
  let hash = '';

  const hashIndex = urlString.indexOf('#');
  const queryIndex = urlString.indexOf('?');

  if (hashIndex !== -1) {
    hash = urlString.substring(hashIndex + 1);
  }

  if (queryIndex !== -1) {
    search =
      hashIndex !== -1 && hashIndex > queryIndex
        ? urlString.substring(queryIndex + 1, hashIndex)
        : urlString.substring(queryIndex + 1);
  }

  const parseParams = (str: string): Record<string, string> => {
    const params: Record<string, string> = {};
    if (!str) return params;
    const cleanStr = str.replace(/^[#?]/, '');
    const pairs = cleanStr.split('&');
    for (const pair of pairs) {
      if (!pair) continue;
      const [key, value] = pair.split('=');
      if (key) {
        params[decodeURIComponent(key)] = decodeURIComponent(value || '');
      }
    }
    return params;
  };

  const hashParams = parseParams(hash);
  const queryParams = parseParams(search);

  return {
    accessToken: hashParams.access_token || queryParams.access_token,
    idToken: hashParams.id_token || queryParams.id_token,
    code: queryParams.code || hashParams.code,
    error: queryParams.error || hashParams.error,
    errorDescription:
      queryParams.error_description || hashParams.error_description,
  };
}

function getNativeGoogleClientAndRedirect(): {
  clientId: string;
  redirectUri: string;
  isNativeClient: boolean;
} | null {
  const rawId =
    Platform.OS === 'android'
      ? envConfig.googleAndroidClientId
      : Platform.OS === 'ios'
        ? envConfig.googleIosClientId
        : undefined;

  if (!rawId) return null;
  const prefix = rawId.replace(/\.apps\.googleusercontent\.com$/i, '');
  return {
    clientId: rawId,
    redirectUri: `com.googleusercontent.apps.${prefix}:/oauthredirect`,
    isNativeClient: true,
  };
}

export function useGoogleAuth() {
  const { loginWithGoogle, isGoogleLoggingIn } = useAuth();
  const [isPrompting, setIsPrompting] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const getRedirectUri = useCallback(() => {
    if (Platform.OS !== 'web') {
      const nativeCfg = getNativeGoogleClientAndRedirect();
      if (nativeCfg) {
        return nativeCfg.redirectUri;
      }
    }

    if (envConfig.googleRedirectUri) {
      return envConfig.googleRedirectUri;
    }

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return `${window.location.origin}/auth/google/callback`;
    }

    return Linking.createURL('auth/google/callback', {
      scheme: 'peacetweetmobile',
    });
  }, []);

  const promptGoogleTokens = useCallback(async () => {
    setGoogleError(null);
    const nativeCfg =
      Platform.OS !== 'web' ? getNativeGoogleClientAndRedirect() : null;
    const clientId = nativeCfg?.clientId || getValidatedGoogleClientId();
    const redirectUri = nativeCfg?.redirectUri || getRedirectUri();

    setIsPrompting(true);

    try {
      let authUrl = '';
      let pkceVerifier: string | null = null;

      if (Platform.OS === 'web') {
        authUrl =
          `https://accounts.google.com/o/oauth2/v2/auth?` +
          new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid email profile',
            access_type: 'offline',
            prompt: 'select_account',
          }).toString();
      } else if (nativeCfg?.isNativeClient) {
        pkceVerifier = `${generateNonce()}${generateNonce()}`;
        const base64Digest = await Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          pkceVerifier,
          { encoding: Crypto.CryptoEncoding.BASE64 }
        );
        const codeChallenge = base64Digest
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');

        authUrl =
          `https://accounts.google.com/o/oauth2/v2/auth?` +
          new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid email profile',
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            prompt: 'select_account',
          }).toString();
      } else {
        authUrl =
          `https://accounts.google.com/o/oauth2/v2/auth?` +
          new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid email profile',
            prompt: 'select_account',
          }).toString();
      }

      const result = await WebBrowser.openAuthSessionAsync(
        authUrl,
        redirectUri
      );

      if (result.type === 'success' && result.url) {
        const parsed = parseOAuthUrl(result.url);

        if (parsed.error) {
          const err = parsed.errorDescription || parsed.error;
          setGoogleError(err);
          throw new Error(err);
        }

        if (nativeCfg?.isNativeClient && parsed.code && pkceVerifier) {
          const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              client_id: clientId,
              code: parsed.code,
              code_verifier: pkceVerifier,
              redirect_uri: redirectUri,
              grant_type: 'authorization_code',
            }).toString(),
          });
          const tokenData = (await tokenRes.json()) as {
            access_token?: string;
            id_token?: string;
            error?: string;
            error_description?: string;
          };

          if (!tokenRes.ok || (!tokenData.access_token && !tokenData.id_token)) {
            const err =
              tokenData.error_description ||
              tokenData.error ||
              'Failed to exchange Google authorization code.';
            setGoogleError(err);
            throw new Error(err);
          }

          return {
            idToken: tokenData.id_token,
            accessToken: tokenData.access_token,
          };
        }

        if (!parsed.idToken && !parsed.accessToken && !parsed.code) {
          const err = 'No credentials returned from Google.';
          setGoogleError(err);
          throw new Error(err);
        }

        return {
          idToken: parsed.idToken,
          accessToken: parsed.accessToken,
          code: parsed.code,
          redirectUri,
        };
      }
      return null;
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Google authentication failed.';
      setGoogleError(msg);
      throw err;
    } finally {
      setIsPrompting(false);
    }
  }, [getRedirectUri]);

  const promptGoogleSignIn = useCallback(async () => {
    const tokens = await promptGoogleTokens();
    if (tokens) {
      await loginWithGoogle(tokens);
    }
  }, [promptGoogleTokens, loginWithGoogle]);

  return {
    promptGoogleSignIn,
    promptGoogleTokens,
    isLoading: isPrompting || isGoogleLoggingIn,
    googleError,
    setGoogleError,
    redirectUri: getRedirectUri(),
  };
}
