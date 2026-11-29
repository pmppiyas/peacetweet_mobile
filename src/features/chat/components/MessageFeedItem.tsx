import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Platform,
  StyleSheet,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { useUi } from '@/providers/UiProvider';
import { AppIcon } from '@/components/ui/Icon';
import { RootOverlayPortal } from '@/components/ui/RootOverlayPortal';
import { ChatMessage, ChatUser } from '../types/chat.types';
import { ChatAvatar } from './ChatAvatar';

export interface MessageFeedItemProps {
  message: ChatMessage;
  isMe: boolean;
  showAvatar: boolean;
  showDateSeparator?: boolean;
  otherUser?: ChatUser | null;
  isLastFromMe?: boolean;
  onStartEdit?: (message: ChatMessage) => void;
  onRequestDelete?: (message: ChatMessage) => void;
}

export function formatMessageDateHeader(
  dateStr: string,
  locale: 'bn' | 'en'
): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return locale === 'bn' ? 'আজ' : 'Today';
  }

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return locale === 'bn' ? 'গতকাল' : 'Yesterday';
  }

  return date.toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatMessageTime(
  dateStr: string,
  locale: 'bn' | 'en'
): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(locale === 'bn' ? 'bn-BD' : 'en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function MessageFeedItem({
  message,
  isMe,
  showAvatar,
  showDateSeparator = false,
  otherUser,
  isLastFromMe = false,
  onStartEdit,
  onRequestDelete,
}: MessageFeedItemProps) {
  const { locale, theme } = useUi();
  const isTemp = message.id.startsWith('temp');
  const isDelivered = !isTemp && Boolean(message.isDelivered);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const menuRef = useRef<any>(null);
  const bubbleRef = useRef<any>(null);

  const closeMenu = useCallback(() => {
    setIsMenuOpen(false);
  }, []);

  const openMenu = useCallback(() => {
    if (isMenuOpen) {
      setIsMenuOpen(false);
      return;
    }
    const targetNode = bubbleRef.current || menuRef.current;
    if (targetNode?.measureInWindow) {
      targetNode.measureInWindow(
        (x: number, y: number, width: number, height: number) => {
          setMenuAnchor({ x, y, width, height });
          setIsMenuOpen(true);
        }
      );
    } else {
      setMenuAnchor(null);
      setIsMenuOpen(true);
    }
  }, [isMenuOpen]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !isMenuOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsMenuOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [isMenuOpen]);

  const isDeleted =
    Boolean(message.isDeleted) ||
    message.text === 'মেসেজটি মুছে ফেলা হয়েছে' ||
    message.text === 'মেসেজ মুছে ফেলা হয়েছে' ||
    message.text === 'This message was deleted' ||
    message.text === 'Message was deleted';
  const otherName = otherUser?.name || message.sender?.name || 'User';

  const handleCopy = () => {
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      message.text
    ) {
      navigator.clipboard.writeText(message.text).catch(() => {});
    }
    setIsMenuOpen(false);
  };

  const menuWidth = 172;
  const menuItemsCount = 1 + (onStartEdit ? 1 : 0) + (onRequestDelete ? 1 : 0);
  const estimatedMenuHeight = menuItemsCount * 44 + 14;
  const rawLeft = menuAnchor
    ? isMe
      ? menuAnchor.x + menuAnchor.width - menuWidth
      : menuAnchor.x
    : Math.max(16, (windowWidth || 360) - menuWidth - 16);
  const menuLeft = Math.max(
    12,
    Math.min(rawLeft, (windowWidth || 360) - menuWidth - 12)
  );
  const rawTop = menuAnchor
    ? menuAnchor.y - estimatedMenuHeight - 8 >= 72
      ? menuAnchor.y - estimatedMenuHeight - 8
      : menuAnchor.y + menuAnchor.height + 8
    : Math.max(80, ((windowHeight || 700) - estimatedMenuHeight) / 2);
  const menuTop = Math.max(
    72,
    Math.min(rawTop, (windowHeight || 700) - estimatedMenuHeight - 24)
  );

  return (
    <View className="space-y-2 mb-2.5">
      {/* Date Header Separator */}
      {showDateSeparator ? (
        <View className="items-center justify-center my-3">
          <View className="px-3 py-1 rounded-full bg-[#e4e6eb]/80 dark:bg-[#393a3b]/80">
            <Text className="text-[12px] font-semibold text-[#65676b] dark:text-[#b0b3b8]">
              {formatMessageDateHeader(message.createdAt, locale)}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Message Row */}
      <View
        className={`flex-row items-end gap-2 relative ${
          isMe ? 'justify-end' : 'justify-start'
        }`}>
        {/* Other User Avatar */}
        {!isMe ? (
          <View className="w-8 h-8 shrink-0 items-center justify-center">
            {showAvatar ? (
              <ChatAvatar
                name={otherName}
                avatarUrl={otherUser?.avatarUrl || message.sender?.avatarUrl}
                size="xs"
              />
            ) : (
              <View className="w-8" />
            )}
          </View>
        ) : null}

        {/* Action Controls for Me */}
        {isMe && !isDeleted && !isTemp ? (
          <View
            ref={menuRef}
            className="relative shrink-0 self-center z-30">
            <Pressable
              onPress={openMenu}
              className="p-1.5 rounded-full active:bg-[#e4e6eb] dark:active:bg-[#3a3b3c]">
              <AppIcon
                android="more_vert"
                ios="ellipsis"
                size={17}
                color="#65676b"
              />
            </Pressable>
          </View>
        ) : null}

        {isMenuOpen ? (
          <RootOverlayPortal>
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              <Pressable
                onPress={closeMenu}
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: 'rgba(0, 0, 0, 0.14)' },
                ]}
              />
              <View
                style={{
                  position: 'absolute',
                  top: menuTop,
                  left: menuLeft,
                  width: menuWidth,
                  elevation: 12,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.18,
                  shadowRadius: 14,
                }}
                className="rounded-2xl border border-[#e4e6eb] dark:border-[#393a3b] bg-white dark:bg-[#242526] py-1.5 overflow-hidden">
                <Pressable
                  onPress={handleCopy}
                  className="w-full flex-row items-center gap-3 px-3.5 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]">
                  <AppIcon
                    android="content_copy"
                    ios="doc.on.doc"
                    size={17}
                    color={theme === 'dark' ? '#e4e6eb' : '#050505'}
                  />
                  <Text className="text-[14px] font-medium text-[#050505] dark:text-[#e4e6eb]">
                    {locale === 'bn' ? 'কপি করুন' : 'Copy'}
                  </Text>
                </Pressable>

                {onStartEdit ? (
                  <Pressable
                    onPress={() => {
                      closeMenu();
                      onStartEdit(message);
                    }}
                    className="w-full flex-row items-center gap-3 px-3.5 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]">
                    <AppIcon
                      android="edit"
                      ios="pencil"
                      size={17}
                      color={theme === 'dark' ? '#e4e6eb' : '#050505'}
                    />
                    <Text className="text-[14px] font-medium text-[#050505] dark:text-[#e4e6eb]">
                      {locale === 'bn' ? 'এডিট করুন' : 'Edit'}
                    </Text>
                  </Pressable>
                ) : null}

                {onRequestDelete ? (
                  <Pressable
                    onPress={() => {
                      closeMenu();
                      onRequestDelete(message);
                    }}
                    className="w-full flex-row items-center gap-3 px-3.5 py-2.5 active:bg-red-50 dark:active:bg-red-950/30">
                    <AppIcon
                      android="delete"
                      ios="trash"
                      size={17}
                      color="#dc2626"
                    />
                    <Text className="text-[14px] font-medium text-red-600 dark:text-red-400">
                      {locale === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </RootOverlayPortal>
        ) : null}

        {/* Message Bubble & Status Container */}
        <View
          ref={bubbleRef}
          className={`max-w-[78%] sm:max-w-[70%] flex-col ${
            isMe ? 'items-end' : 'items-start'
          }`}>
          <Pressable
            onLongPress={() => {
              if (isMe && !isDeleted && !isTemp) {
                openMenu();
              }
            }}
            className={`px-4 py-2.5 relative ${
              isDeleted
                ? 'opacity-60 bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl'
                : isMe
                  ? 'bg-primary-500 rounded-2xl rounded-br-xs'
                  : 'bg-[#e6e9ef] dark:bg-[#3a3b3c] rounded-2xl rounded-bl-xs'
            } ${isTemp ? 'opacity-95' : ''}`}>
            {isDeleted ? (
              <View className="flex-row items-center gap-1.5">
                <AppIcon
                  android="block"
                  ios="nosign"
                  size={15}
                  color="#9ca3af"
                />
                <Text className="text-[13.5px] italic text-gray-500">
                  {locale === 'bn'
                    ? 'মেসেজটি মুছে ফেলা হয়েছে'
                    : 'This message was deleted'}
                </Text>
              </View>
            ) : (
              <Text
                className={`text-[15.5px] leading-[22px] ${
                  isMe ? 'text-white' : 'text-[#050505] dark:text-[#e4e6eb]'
                }`}>
                {message.text}
              </Text>
            )}

            {/* Timestamp & Meta Information inside Bubble */}
            <View className="flex-row items-center justify-end gap-1 mt-1">
              {message.isEdited && !isDeleted ? (
                <Text
                  className={`text-[11px] italic ${
                    isMe
                      ? 'text-white/80'
                      : 'text-[#65676b] dark:text-[#b0b3b8]'
                  }`}>
                  {locale === 'bn' ? '(সম্পাদিত)' : '(edited)'}
                </Text>
              ) : null}

              <Text
                className={`text-[11px] ${
                  isMe
                    ? 'text-white/80'
                    : 'text-[#65676b] dark:text-[#b0b3b8]'
                }`}>
                {formatMessageTime(message.createdAt, locale)}
              </Text>

              {isMe && !isDeleted ? (
                <AppIcon
                  android={
                    isTemp
                      ? 'schedule'
                      : message.isRead
                      ? 'done_all'
                      : isDelivered
                      ? 'done_all'
                      : 'check'
                  }
                  ios={
                    isTemp
                      ? 'clock'
                      : message.isRead
                      ? 'checkmark.circle.fill'
                      : isDelivered
                      ? 'checkmark.circle'
                      : 'checkmark'
                  }
                  size={12}
                  color={
                    isTemp
                      ? 'rgba(255,255,255,0.65)'
                      : message.isRead
                      ? '#7dd3fc'
                      : isDelivered
                      ? 'rgba(255,255,255,0.92)'
                      : 'rgba(255,255,255,0.75)'
                  }
                />
              ) : null}
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
