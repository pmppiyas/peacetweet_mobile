import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  Pressable,
  ActivityIndicator,
  Platform,
  Animated,
  PanResponder,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { AppIcon } from '@/components/ui/Icon';
import { FeedItem } from '../types/feed.types';
import {
  SUPPORT_EMAIL,
  buildSupportPlainText,
  recordFeedbackSilently,
  sendSupportDirectMessage,
  sendSupportEmail,
} from '@/lib/utils/supportDispatch';

export interface ReportPostModalProps {
  visible: boolean;
  onClose: () => void;
  post: FeedItem;
}

const REPORT_REASONS = [
  { id: 'SPAM', labelEn: 'Spam or Scam', labelBn: 'স্প্যাম বা প্রতারণা' },
  {
    id: 'INAPPROPRIATE',
    labelEn: 'Inappropriate or Offensive',
    labelBn: 'অনুপযুক্ত বা আপত্তিকর কনটেন্ট',
  },
  {
    id: 'FALSE_INFO',
    labelEn: 'False Information',
    labelBn: 'ভুল বা বিভ্রান্তিকর তথ্য',
  },
  {
    id: 'HATE_SPEECH',
    labelEn: 'Harassment or Hate Speech',
    labelBn: 'হয়রানি বা বিদ্বেষমূলক বক্তব্য',
  },
  { id: 'OTHER', labelEn: 'Other', labelBn: 'অন্যান্য' },
];

export function ReportPostModal({ visible, onClose, post }: ReportPostModalProps) {
  const { locale, theme } = useUi();
  const { user, isAuthenticated } = useAuth();
  const isDark = theme === 'dark';
  const { height: windowHeight } = useWindowDimensions();

  const [selectedReason, setSelectedReason] = useState<string>('SPAM');
  const [details, setDetails] = useState('');
  const [sendingMode, setSendingMode] = useState<'dm' | 'email' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const fullHeight = windowHeight || 550;
  const translateY = useRef(new Animated.Value(fullHeight)).current;
  const isClosingRef = useRef(false);

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, fullHeight],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      translateY.setValue(fullHeight);
      Animated.timing(translateY, {
        toValue: 0,
        duration: 220,
        useNativeDriver: false,
      }).start();
    }
  }, [visible, fullHeight]);

  const handleReset = () => {
    setSelectedReason('SPAM');
    setDetails('');
    setErrorMessage(null);
    setIsSuccess(false);
  };

  const closeWithSlideDown = () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;

    Animated.timing(translateY, {
      toValue: fullHeight,
      duration: 180,
      useNativeDriver: false,
    }).start(() => {
      handleReset();
      onClose();
    });
  };

  const snapBackToTop = () => {
    if (isClosingRef.current) return;
    Animated.spring(translateY, {
      toValue: 0,
      bounciness: 4,
      useNativeDriver: false,
    }).start();
  };

  // PanResponder for the top drag bar & header
  const headerPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          translateY.setValue(gs.dy);
        }
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 55 || gs.vy > 0.35) {
          closeWithSlideDown();
        } else {
          snapBackToTop();
        }
      },
      onPanResponderTerminate: () => {
        snapBackToTop();
      },
    })
  ).current;

  // PanResponder for the body
  const bodyPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        gs.dy > 8 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.2,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          translateY.setValue(gs.dy);
        }
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 55 || gs.vy > 0.35) {
          closeWithSlideDown();
        } else {
          snapBackToTop();
        }
      },
      onPanResponderTerminate: () => {
        snapBackToTop();
      },
    })
  ).current;

  const buildReportPayload = () => {
    const reasonObj = REPORT_REASONS.find((r) => r.id === selectedReason);
    const reasonLabel =
      (locale === 'bn' ? reasonObj?.labelBn : reasonObj?.labelEn) || selectedReason;
    const reportSubject = `Post Report: ${reasonLabel} (${post.id})`;
    const bodyMessage =
      details.trim() ||
      (locale === 'bn'
        ? `পোস্টটি "${reasonLabel}" কারণে রিপোর্ট করা হয়েছে।`
        : `Reported this post for: ${reasonLabel}.`);

    const plainText = buildSupportPlainText({
      subject: reportSubject,
      message: bodyMessage,
      categoryLabel: `Report (${reasonLabel})`,
      senderName: user?.name || undefined,
      senderUsername: user?.username || undefined,
      senderEmail: user?.email || undefined,
      postId: post.id,
      postAuthorName: post.author?.name || undefined,
      postAuthorUsername: post.author?.username || undefined,
    });

    return { reportSubject, plainText };
  };

  const handleSubmit = async (mode: 'dm' | 'email') => {
    setErrorMessage(null);
    if (mode === 'dm' && !isAuthenticated) {
      closeWithSlideDown();
      router.push('/login');
      return;
    }

    const { reportSubject, plainText } = buildReportPayload();
    setSendingMode(mode);
    try {
      if (mode === 'dm') {
        void recordFeedbackSilently({
          name: user?.name,
          email: user?.email,
          type: 'CONTENT',
          subject: reportSubject,
          description: plainText,
        });
        await sendSupportDirectMessage({
          plainText,
          currentUser: user,
        });
      } else {
        await sendSupportEmail({
          name: user?.name,
          email: user?.email,
          type: 'CONTENT',
          subject: reportSubject,
          plainText,
        });
      }

      setIsSuccess(true);
      setTimeout(() => {
        closeWithSlideDown();
      }, 1500);
    } catch (err: any) {
      const errCode = err?.message;
      setErrorMessage(
        mode === 'dm'
          ? errCode === 'SELF_ACCOUNT'
            ? locale === 'bn'
              ? 'অফিসিয়াল অ্যাকাউন্ট থেকে নিজেকে মেসেজ পাঠানো যাবে না; ইমেইল ব্যবহার করুন।'
              : 'Cannot message your own official account; please use Email.'
            : locale === 'bn'
              ? 'মেসেজে রিপোর্ট পাঠানো যায়নি। ইমেইল দিয়ে চেষ্টা করুন।'
              : 'Could not send report via message. Please try Email.'
          : locale === 'bn'
            ? `ইমেইল অ্যাপ খোলা যায়নি (${SUPPORT_EMAIL})।`
            : `Could not open email app (${SUPPORT_EMAIL}).`
      );
    } finally {
      setSendingMode(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={closeWithSlideDown}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'transparent',
          justifyContent: 'flex-end',
        }}>
        {/* Pinned light black backdrop overlay (fades in/out, does NOT slide from bottom) */}
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.4)',
            opacity: backdropOpacity,
          }}>
          <Pressable
            style={{ flex: 1, width: '100%', height: '100%' }}
            onPress={closeWithSlideDown}
          />
        </Animated.View>

        <Animated.View
          style={{
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            transform: [{ translateY }],
          }}>
          <View
            style={{
              width: '100%',
              backgroundColor: isDark ? '#242526' : '#f5f6f8',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              overflow: 'hidden',
              borderTopWidth: 1,
              borderColor: isDark ? '#393a3b' : '#d9dde4',
              paddingBottom: Platform.OS === 'ios' ? 32 : 16,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: -4 },
              shadowOpacity: isDark ? 0.35 : 0.1,
              shadowRadius: 16,
              elevation: 20,
            }}>
            {/* Top Drag Handle & Header */}
            <View
              {...headerPanResponder.panHandlers}
              className="w-full select-none"
              style={{ cursor: 'grab' as any }}>
              <Pressable
                onPress={closeWithSlideDown}
                className="w-full items-center pt-3 pb-1.5 active:opacity-75">
                <View
                  style={{
                    width: 44,
                    height: 5,
                    borderRadius: 999,
                    backgroundColor: isDark ? '#5a5b5c' : '#bcc0c4',
                  }}
                />
              </Pressable>

              {/* Header */}
              <View
                style={{
                  borderBottomWidth: 1,
                  borderBottomColor: isDark ? '#393a3b' : '#e6e9ef',
                }}
                className="px-5 py-2.5 flex-row items-center justify-between">
                <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb]">
                  {locale === 'bn' ? 'পোস্ট রিপোর্ট করুন' : 'Report Post'}
                </Text>
                <Pressable
                  onPress={closeWithSlideDown}
                  className="h-8 w-8 rounded-full bg-[#e6e9ef] dark:bg-[#3a3b3c] items-center justify-center active:opacity-70">
                  <AppIcon
                    android="close"
                    size={18}
                    color={isDark ? '#e4e6eb' : '#050505'}
                  />
                </Pressable>
              </View>
            </View>

            {isSuccess ? (
              <View className="p-8 items-center justify-center">
                <View className="h-16 w-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 items-center justify-center mb-3">
                  <AppIcon android="check" size={32} color="#10b981" />
                </View>
                <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] text-center">
                  {locale === 'bn'
                    ? 'আপনার রিপোর্টটি গৃহীত হয়েছে'
                    : 'Report Received'}
                </Text>
                <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] text-center mt-1">
                  {locale === 'bn'
                    ? 'আমাদের টিম এটি পর্যালোচনা করবে। ধন্যবাদ।'
                    : 'Thank you for helping keep PeaceTweet safe.'}
                </Text>
              </View>
            ) : (
              <View className="p-5">
                {/* Reason list - pulls sheet down if swiped */}
                <View {...bodyPanResponder.panHandlers}>
                  <Text className="text-xs font-semibold text-[#65676b] dark:text-[#b0b3b8] mb-3 select-none">
                    {locale === 'bn'
                      ? 'রিপোর্ট করার কারণ নির্বাচন করুন:'
                      : 'Please select a reason for reporting:'}
                  </Text>

                  {/* Reason options */}
                  <View className="gap-2 mb-4">
                    {REPORT_REASONS.map((r) => {
                      const isSelected = selectedReason === r.id;
                      return (
                        <Pressable
                          key={r.id}
                          onPress={() => setSelectedReason(r.id)}
                          style={{
                            borderColor: isSelected
                              ? '#0866FF'
                              : isDark
                                ? '#393a3b'
                                : '#e4e6eb',
                            backgroundColor: isSelected
                              ? isDark
                                ? 'rgba(8, 102, 255, 0.15)'
                                : '#f0f7ff'
                              : 'transparent',
                          }}
                          className="flex-row items-center justify-between p-3 rounded-xl border active:opacity-75">
                          <Text
                            className={`text-xs font-medium ${
                              isSelected
                                ? 'font-bold text-[#0866FF]'
                                : 'text-[#050505] dark:text-[#e4e6eb]'
                            }`}>
                            {locale === 'bn' ? r.labelBn : r.labelEn}
                          </Text>
                          <View
                            style={{
                              borderColor: isSelected
                                ? '#0866FF'
                                : isDark
                                  ? '#5a5b5c'
                                  : '#bcc0c4',
                            }}
                            className="h-4 w-4 rounded-full border items-center justify-center">
                            {isSelected && (
                              <View className="h-2 w-2 rounded-full bg-[#0866FF]" />
                            )}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Optional details input */}
                <TextInput
                  multiline
                  numberOfLines={2}
                  value={details}
                  onChangeText={setDetails}
                  placeholder={
                    locale === 'bn'
                      ? 'অতিরিক্ত বিবরণ লিখুন (ঐচ্ছিক)...'
                      : 'Additional details (optional)...'
                  }
                  placeholderTextColor="#8e8e93"
                  style={{
                    minHeight: 60,
                    textAlignVertical: 'top',
                    color: isDark ? '#e4e6eb' : '#050505',
                    fontSize: 12,
                  }}
                  className="w-full bg-[#f8f9fa] dark:bg-[#18191a] p-3 rounded-xl border border-[#e4e6eb] dark:border-[#393a3b] mb-4"
                />

                {/* Inline Error Notice */}
                {errorMessage ? (
                  <Text className="text-xs font-medium text-rose-600 dark:text-rose-400 mb-3">
                    {errorMessage}
                  </Text>
                ) : null}

                {/* Action buttons: Direct Message or Email + Cancel */}
                <View className="gap-2.5">
                  <View className="flex-row items-center gap-2.5">
                    <Pressable
                      disabled={sendingMode !== null}
                      onPress={() => handleSubmit('dm')}
                      style={{
                        backgroundColor: isDark
                          ? 'rgba(8, 102, 255, 0.22)'
                          : '#e8f1ff',
                        borderColor: isDark
                          ? 'rgba(69, 153, 255, 0.45)'
                          : '#bfd8ff',
                      }}
                      className="flex-1 py-2.5 px-3 rounded-xl border flex-row items-center justify-center gap-1.5 active:opacity-80">
                      {sendingMode === 'dm' ? (
                        <ActivityIndicator size="small" color="#0866FF" />
                      ) : (
                        <AppIcon
                          android="chat_bubble"
                          ios="bubble.left.fill"
                          size={15}
                          color={isDark ? '#60a5fa' : '#0866FF'}
                        />
                      )}
                      <Text
                        className="text-xs font-bold"
                        style={{ color: isDark ? '#60a5fa' : '#0866FF' }}>
                        {locale === 'bn' ? 'ডাইরেক্ট মেসেজ' : 'Direct Message'}
                      </Text>
                    </Pressable>

                    <Pressable
                      disabled={sendingMode !== null}
                      onPress={() => handleSubmit('email')}
                      style={{
                        backgroundColor: isDark
                          ? 'rgba(13, 148, 136, 0.2)'
                          : '#ecfdf5',
                        borderColor: isDark
                          ? 'rgba(45, 212, 191, 0.4)'
                          : '#a7f3d0',
                      }}
                      className="flex-1 py-2.5 px-3 rounded-xl border flex-row items-center justify-center gap-1.5 active:opacity-80">
                      {sendingMode === 'email' ? (
                        <ActivityIndicator size="small" color="#0d9488" />
                      ) : (
                        <AppIcon
                          android="mail"
                          ios="envelope.fill"
                          size={15}
                          color={isDark ? '#2dd4bf' : '#0d9488'}
                        />
                      )}
                      <Text
                        className="text-xs font-bold"
                        style={{ color: isDark ? '#2dd4bf' : '#0d9488' }}>
                        {locale === 'bn' ? 'ইমেইল পাঠান' : 'Send Email'}
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={closeWithSlideDown}
                    className="w-full py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 items-center justify-center active:opacity-75">
                    <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      {locale === 'bn' ? 'বাতিল করুন' : 'Cancel'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
