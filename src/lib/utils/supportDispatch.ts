import { Linking } from 'react-native';
import { apiClient } from '@/lib/api/client';
import { API_ENDPOINTS } from '@/constants/api';
import { chatApi } from '@/features/chat/api/chat.api';
import { profileApi } from '@/features/profile/api/profile.api';
import { soundEffects } from '@/lib/sound/soundEffects';
import { User } from '@/types/user.types';

export const SUPPORT_EMAIL = 'connect.peacetweet@gmail.com';
export const SUPPORT_USERNAME = 'peacetweet';

export interface SupportPlainTextInput {
  subject: string;
  message: string;
  categoryLabel?: string;
  senderName?: string | null;
  senderUsername?: string | null;
  senderEmail?: string | null;
  postId?: string;
  postAuthorName?: string | null;
  postAuthorUsername?: string | null;
}

export function buildSupportPlainText(input: SupportPlainTextInput): string {
  const cleanSubject = input.subject.trim() || 'PeaceTweet Support';
  const cleanMessage = input.message.trim() || 'No additional message provided.';

  const lines: string[] = [`Subject: ${cleanSubject}`];

  if (input.categoryLabel) {
    lines.push(`Type: ${input.categoryLabel}`);
  }
  if (input.postId) {
    lines.push(`Post ID: ${input.postId}`);
    if (input.postAuthorName || input.postAuthorUsername) {
      const authorLabel = [
        input.postAuthorName,
        input.postAuthorUsername ? `@${input.postAuthorUsername}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      lines.push(`Post Author: ${authorLabel}`);
    }
    lines.push(`Post Link: https://peacetweet.com/post/${input.postId}`);
  }

  const fromParts = [
    input.senderName?.trim(),
    input.senderUsername ? `@${input.senderUsername}` : '',
    input.senderEmail?.trim(),
  ].filter(Boolean);
  if (fromParts.length > 0) {
    lines.push(`From: ${fromParts.join(' | ')}`);
  }

  lines.push('');
  lines.push(`Message:\n${cleanMessage}`);

  return lines.join('\n');
}

async function resolveSupportUserId(currentUserId?: string): Promise<string | null> {
  try {
    const profile = await profileApi.getUserProfile(SUPPORT_USERNAME);
    if (profile?.id) {
      return profile.id;
    }
  } catch {}

  try {
    const res = await chatApi.searchUsersAndFriends(
      SUPPORT_USERNAME,
      currentUserId
    );
    const all = [...res.friends, ...res.others];
    const match =
      all.find(
        (u) => u.username?.toLowerCase() === SUPPORT_USERNAME.toLowerCase()
      ) || all[0];
    if (match?.id) {
      return match.id;
    }
  } catch {}

  return null;
}

export async function recordFeedbackSilently(params: {
  name?: string | null;
  email?: string | null;
  type: 'SUGGESTION' | 'BUG' | 'CONTENT' | 'OTHER';
  subject: string;
  description: string;
}): Promise<void> {
  const safeName = params.name?.trim() || 'PeaceTweet User';
  const rawEmail = params.email?.trim() || '';
  const safeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
    ? rawEmail
    : 'user@peacetweet.com';
  const rawSubject = params.subject.trim();
  const safeSubject =
    rawSubject.length >= 3 ? rawSubject.slice(0, 200) : `Feedback: ${params.type}`;
  const rawDesc = params.description.trim();
  const safeDesc =
    rawDesc.length >= 10 ? rawDesc.slice(0, 5000) : `${rawDesc} (PeaceTweet App)`;

  try {
    await apiClient.post(API_ENDPOINTS.FEEDBACK.CREATE, {
      name: safeName.slice(0, 100),
      email: safeEmail,
      type: params.type,
      subject: safeSubject,
      description: safeDesc,
    });
  } catch {}
}

export async function sendSupportDirectMessage(params: {
  plainText: string;
  currentUser?: User | null;
}): Promise<{ conversationId: string }> {
  const targetUserId = await resolveSupportUserId(params.currentUser?.id);
  if (!targetUserId) {
    throw new Error('OFFICIAL_ACCOUNT_NOT_FOUND');
  }
  if (params.currentUser?.id && targetUserId === params.currentUser.id) {
    throw new Error('SELF_ACCOUNT');
  }

  const conversation = await chatApi.getOrCreateConversation(targetUserId);
  await chatApi.sendMessage({
    receiverId: targetUserId,
    conversationId: conversation.id,
    text: params.plainText,
  });
  soundEffects.playPost();
  return { conversationId: conversation.id };
}

export async function openSupportEmail(params: {
  subject: string;
  plainText: string;
}): Promise<void> {
  const mailtoUrl =
    `mailto:${SUPPORT_EMAIL}` +
    `?subject=${encodeURIComponent(params.subject.trim() || 'PeaceTweet Feedback')}` +
    `&body=${encodeURIComponent(params.plainText)}`;
  await Linking.openURL(mailtoUrl);
}
