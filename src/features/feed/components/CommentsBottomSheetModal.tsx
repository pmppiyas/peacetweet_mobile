import React, { useRef, useEffect, useState, useCallback, memo } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  BackHandler,
  Animated,
  Easing,
  PanResponder,
  NativeSyntheticEvent,
  NativeScrollEvent,
  useWindowDimensions,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  DuaReferenceItem,
  FeedItem,
  PostComment,
} from '@/features/feed/types/feed.types';
import { AppIcon } from '@/components/ui/Icon';
import { RootOverlayPortal } from '@/components/ui/RootOverlayPortal';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { normalizeMediaUrl } from '@/features/uploads/api/uploads.api';
import Svg, { Path, Circle } from 'react-native-svg';

export interface CommentsBottomSheetModalProps {
  visible: boolean;
  onClose: () => void;
  post?: FeedItem | null;
  commentCount: number;
  comments: PostComment[];
  isLoadingComments: boolean;
  commentText: string;
  onChangeCommentText: (text: string) => void;
  onSubmitComment: (parentId?: string | null, textToSend?: string) => void;
}

export function insertOptimisticComment(
  list: PostComment[],
  newComment: PostComment
): PostComment[] {
  if (!newComment.parentId) {
    return [newComment, ...list];
  }
  const addReply = (items: PostComment[]): PostComment[] =>
    items.map((item) => {
      if (item.id === newComment.parentId) {
        const nextReplies = [newComment, ...(item.replies || [])];
        return {
          ...item,
          replies: nextReplies,
          replyCount: nextReplies.length,
        };
      }
      if (item.replies && item.replies.length > 0) {
        return {
          ...item,
          replies: addReply(item.replies),
        };
      }
      return item;
    });
  return addReply(list);
}

export function resolveOptimisticComment(
  list: PostComment[],
  tempId: string,
  resolved?: PostComment
): PostComment[] {
  return list.map((item) => {
    if (item.id === tempId) {
      return resolved
        ? {
            ...resolved,
            replies: item.replies || resolved.replies || [],
            isPosting: false,
          }
        : { ...item, isPosting: false };
    }
    if (item.replies && item.replies.length > 0) {
      return {
        ...item,
        replies: resolveOptimisticComment(item.replies, tempId, resolved),
      };
    }
    return item;
  });
}

export function removeOptimisticComment(
  list: PostComment[],
  tempId: string
): PostComment[] {
  return list
    .filter((item) => item.id !== tempId)
    .map((item) => {
      if (item.replies && item.replies.length > 0) {
        const nextReplies = removeOptimisticComment(item.replies, tempId);
        return {
          ...item,
          replies: nextReplies,
          replyCount: nextReplies.length,
        };
      }
      return item;
    });
}

function formatCommentTimeAgo(dateStr?: string, locale: 'bn' | 'en' = 'en'): string {
  if (!dateStr) return locale === 'bn' ? 'এখনই' : 'now';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';

  const diffMs = Math.max(0, Date.now() - date.getTime());
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);

  if (diffMin < 1) return locale === 'bn' ? 'এখনই' : 'now';
  if (diffMin < 60) return `${diffMin}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}d`;
  if (diffWeeks < 52) return `${diffWeeks}w`;
  return `${Math.floor(diffDays / 365)}y`;
}

const CommentTreeItem = memo(function CommentTreeItem({
  comment,
  locale,
  isDark,
  depth = 0,
  activeReplyId,
  onSelectReply,
}: {
  comment: PostComment;
  locale: 'bn' | 'en';
  isDark: boolean;
  depth?: number;
  activeReplyId?: string | null;
  onSelectReply: (target: PostComment) => void;
}) {
  const timeLabel = formatCommentTimeAgo(comment.createdAt, locale);
  const replies = comment.replies || [];
  const isReplyTarget = activeReplyId === comment.id;

  return (
    <View style={{ width: '100%' }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 10,
          paddingVertical: 3,
        }}>
        <UserAvatar
          avatarUrl={normalizeMediaUrl(
            comment.author?.avatar || (comment.author as any)?.avatarUrl
          )}
          name={comment.author?.name || 'User'}
          size={depth > 0 ? 'sm' : 'md'}
        />
        <View style={{ flex: 1 }}>
          {/* Comment Bubble (Facebook / Threads style) */}
          <View
            style={{
              backgroundColor: isReplyTarget
                ? isDark
                  ? 'rgba(8, 102, 255, 0.2)'
                  : '#e7f3ff'
                : isDark
                  ? '#303132'
                  : '#f0f2f5',
              borderWidth: isReplyTarget ? 1 : 0,
              borderColor: '#0866FF',
            }}
            className="rounded-2xl px-3.5 py-2.5 self-start max-w-full">
            <View className="flex-row items-center flex-wrap gap-1.5">
              <Text
                selectable={false}
                className="text-[13.5px] font-bold text-[#050505] dark:text-[#e4e6eb] select-none">
                {comment.author?.name || 'User'}
              </Text>
              {comment.isPosting && (
                <View className="rounded-full bg-primary-50 dark:bg-primary-950/60 border border-primary-200 dark:border-primary-800 px-2 py-0.5">
                  <Text className="text-[10px] font-semibold text-primary-600 dark:text-primary-400">
                    {locale === 'bn' ? 'পোস্ট হচ্ছে...' : 'Posting...'}
                  </Text>
                </View>
              )}
            </View>

            <Text
              selectable={true}
              className={`text-[14px] text-[#050505] dark:text-[#e4e6eb] mt-1 leading-[20px] select-text ${
                comment.isPosting ? 'opacity-70' : ''
              }`}>
              {comment.content}
            </Text>
          </View>

          {/* Timestamp & Reply Action Row */}
          <View className="flex-row items-center gap-3.5 mt-1.5 ml-2">
            {!!timeLabel && (
              <Text
                selectable={false}
                className="text-[11.5px] font-normal text-[#65676b] dark:text-[#b0b3b8] select-none">
                {timeLabel}
              </Text>
            )}

            <Pressable
              disabled={!!comment.isPosting}
              onPress={() => onSelectReply(comment)}
              hitSlop={6}
              className="py-0.5 active:opacity-70">
              <Text
                style={{
                  color: isReplyTarget
                    ? '#0866FF'
                    : isDark
                      ? '#b0b3b8'
                      : '#65676b',
                }}
                className="text-[12px] font-bold">
                {locale === 'bn' ? 'রিপ্লাই' : 'Reply'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {replies.length > 0 && (
        <View
          style={{
            marginLeft: depth === 0 ? 38 : 22,
            marginTop: 6,
            paddingLeft: 12,
            borderLeftWidth: 2,
            borderLeftColor: isDark ? '#393a3b' : '#e4e6eb',
            gap: 8,
          }}>
          {replies.map((reply) => (
            <CommentTreeItem
              key={reply.id}
              comment={reply}
              locale={locale}
              isDark={isDark}
              depth={depth + 1}
              activeReplyId={activeReplyId}
              onSelectReply={onSelectReply}
            />
          ))}
        </View>
      )}
    </View>
  );
});

const EmptyCommentsIllustration = memo(function EmptyCommentsIllustration({
  isDark,
}: {
  isDark: boolean;
}) {
  return (
    <View className="relative items-center justify-center mb-4">
      {/* Soft circular background badge */}
      <View
        style={{
          width: 80,
          height: 80,
          borderRadius: 40,
          backgroundColor: isDark ? 'rgba(8, 102, 255, 0.12)' : '#e7f3ff',
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: isDark ? 'rgba(8, 102, 255, 0.25)' : '#d0e7ff',
        }}>
        <Svg width="46" height="46" viewBox="0 0 48 48" fill="none">
          {/* Back Bubble in subtle accent */}
          <Path
            d="M32 10H16C12.6863 10 10 12.6863 10 16V28C10 30.5 11.5 32.5 13.7 33.4L11 39L18.5 36H32C35.3137 36 38 33.3137 38 30V16C38 12.6863 35.3137 10 32 10Z"
            fill={isDark ? '#2a4365' : '#bfdbfe'}
            opacity={0.85}
          />
          {/* Front Main Bubble in primary blue */}
          <Path
            d="M36 14H20C16.6863 14 14 16.6863 14 20V32C14 35.3137 16.6863 38 20 38H33.5L40 43L38.2 36.4C40.5 35.3 42 33 42 30V20C42 16.6863 39.3137 14 36 14Z"
            fill="#0866FF"
          />
          {/* 3 Discussion Dots inside front bubble */}
          <Circle cx="22" cy="26" r="2.2" fill="#ffffff" />
          <Circle cx="28" cy="26" r="2.2" fill="#ffffff" />
          <Circle cx="34" cy="26" r="2.2" fill="#ffffff" />
        </Svg>
      </View>
    </View>
  );
});

interface ResolvedDuaReferenceData {
  structuredRefs: DuaReferenceItem[];
  virtueText: string;
  fallbackText: string;
}

function resolveDuaReferenceData(
  post?: FeedItem | null
): ResolvedDuaReferenceData | null {
  const targetPost = post?.dua
    ? post
    : post?.originalPost?.dua
      ? post.originalPost
      : post;
  const isDuaPost = Boolean(
    targetPost &&
      (targetPost.type === 'DUA' || targetPost.dua || targetPost.duaId)
  );
  if (!isDuaPost) return null;

  const dua = targetPost?.dua;
  if (!dua || (dua as any).isUnavailable) return null;

  const structuredRefs: DuaReferenceItem[] = (dua.references || []).filter(
    (r) => Boolean(r?.reference?.trim() || r?.source?.name?.trim())
  );

  const rawFadilah = String(dua.fadilah || '').trim();
  const formattedStructured = structuredRefs.map((r) =>
    r.source?.name ? `${r.source.name}: ${r.reference}` : r.reference
  );
  const matchesStructured =
    Boolean(rawFadilah) &&
    (formattedStructured.includes(rawFadilah) ||
      formattedStructured.join(' • ') === rawFadilah);

  const virtueText =
    structuredRefs.length > 0 && rawFadilah && !matchesStructured
      ? rawFadilah
      : '';

  const fallbackText =
    structuredRefs.length === 0
      ? String(
          (dua as any)?.reference ||
            rawFadilah ||
            (targetPost as any)?.reference ||
            ''
        ).trim()
      : '';

  if (structuredRefs.length === 0 && !fallbackText) {
    return null;
  }

  return { structuredRefs, virtueText, fallbackText };
}

const PinnedDuaReferenceCard = memo(function PinnedDuaReferenceCard({
  structuredRefs,
  virtueText,
  fallbackText,
  locale,
  isDark,
}: {
  structuredRefs: DuaReferenceItem[];
  virtueText: string;
  fallbackText: string;
  locale: 'bn' | 'en';
  isDark: boolean;
}) {
  const accentColor = isDark ? '#34d399' : '#059669';
  const badgeColor = isDark ? '#6ee7b7' : '#047857';

  return (
    <View
      style={{
        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.1)' : '#ecfdf5',
        borderWidth: 1,
        borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : '#a7f3d0',
      }}
      className="mb-3.5 rounded-2xl px-3.5 py-3">
      <View className="flex-row items-center justify-between gap-2 mb-1.5">
        <View className="flex-row items-center gap-1.5">
          <AppIcon
            android="menu_book"
            ios="book.fill"
            size={15}
            color={accentColor}
          />
          <Text
            style={{ color: isDark ? '#34d399' : '#047857' }}
            className="text-[12.5px] font-bold">
            {locale === 'bn' ? 'রেফারেন্স (সূত্র)' : 'Reference'}
          </Text>
        </View>

        <View
          style={{
            backgroundColor: isDark
              ? 'rgba(16, 185, 129, 0.16)'
              : 'rgba(5, 150, 105, 0.1)',
          }}
          className="flex-row items-center gap-1 px-2 py-0.5 rounded-full">
          <Svg width={11} height={11} viewBox="0 0 24 24" fill={badgeColor}>
            <Path d="M16 3H8v2l2 2v5l-2 2v2h3v5l1 1 1-1v-5h3v-2l-2-2V7l2-2V3z" />
          </Svg>
          <Text
            style={{ color: badgeColor }}
            className="text-[10.5px] font-semibold">
            {locale === 'bn' ? 'পিন করা' : 'Pinned'}
          </Text>
        </View>
      </View>

      {structuredRefs.length > 0 ? (
        <View className="gap-1.5">
          {virtueText ? (
            <Text
              selectable={true}
              className="text-[13.5px] leading-[20px] text-[#1f2937] dark:text-[#d1d5db] mb-1.5 select-text">
              {virtueText}
            </Text>
          ) : null}
          {structuredRefs.map((refItem, idx) => {
            const label = refItem.source?.name
              ? `${refItem.source.name}: ${refItem.reference}`
              : refItem.reference;
            return (
              <View key={refItem.id || `dua-ref-${idx}`} className="gap-0.5">
                <View className="flex-row items-center flex-wrap gap-1.5">
                  <Text
                    selectable={true}
                    className="text-[14px] leading-[21px] text-[#050505] dark:text-[#e4e6eb] select-text">
                    {label}
                  </Text>
                  {refItem.verified ? (
                    <AppIcon
                      android="verified"
                      ios="checkmark.seal.fill"
                      size={14}
                      color={accentColor}
                    />
                  ) : null}
                </View>
                {refItem.note?.trim() ? (
                  <Text
                    selectable={true}
                    className="text-[12.5px] leading-[18px] text-[#4b5563] dark:text-[#b0b3b8] select-text">
                    {refItem.note.trim()}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Text
          selectable={true}
          className="text-[14px] leading-[21px] text-[#050505] dark:text-[#e4e6eb] select-text">
          {fallbackText}
        </Text>
      )}
    </View>
  );
});

const USE_NATIVE_ANIMATION = Platform.OS !== 'web';

export function CommentsBottomSheetModal({
  visible,
  onClose,
  post,
  commentCount,
  comments,
  isLoadingComments,
  commentText,
  onChangeCommentText,
  onSubmitComment,
}: CommentsBottomSheetModalProps) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { locale, theme } = useUi();
  const { height: windowHeight } = useWindowDimensions();
  const isDark = theme === 'dark';
  const duaRefData = resolveDuaReferenceData(post);

  const [isRendered, setIsRendered] = useState(visible);
  const [replyingTo, setReplyingTo] = useState<PostComment | null>(null);
  const replyingToRef = useRef<PostComment | null>(null);
  const textRef = useRef(commentText);
  useEffect(() => {
    textRef.current = commentText;
  }, [commentText]);
  const inputRef = useRef<any>(null);
  const scrollViewRef = useRef<any>(null);
  const keepFocusUntilRef = useRef<number>(0);

  // Keyboard height tracker for Android / translucent modals (only active while visible)
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return;
    }

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const screenHeight = Dimensions.get('screen').height;
      const fromScreenY =
        typeof e.endCoordinates.screenY === 'number' && e.endCoordinates.screenY > 0
          ? screenHeight - e.endCoordinates.screenY
          : 0;
      const measured = Math.max(
        fromScreenY,
        e.endCoordinates.height + (Platform.OS === 'android' ? insets.bottom : 0)
      );
      setKeyboardHeight(measured);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible, insets.bottom]);

  const fullHeight = windowHeight || 700;
  const translateY = useRef(new Animated.Value(fullHeight)).current;
  const scrollOffsetY = useRef(0);
  const isClosingRef = useRef(false);

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, fullHeight],
    outputRange: [0.5, 0],
    extrapolate: 'clamp',
  });

  const [containerHeight, setContainerHeight] = useState(0);
  const [maxContainerHeight, setMaxContainerHeight] = useState(0);

  const topSafe = Math.max(insets.top, Platform.OS === 'android' ? 24 : 12);
  const bottomSafe =
    Platform.OS === 'android'
      ? Math.max(insets.bottom, 28)
      : Math.max(insets.bottom, 14);
  const alreadyShrunk =
    Platform.OS === 'android' && maxContainerHeight > 0 && containerHeight > 0
      ? Math.max(0, maxContainerHeight - containerHeight)
      : 0;
  // On Android adjustResize, AppShell already shrinks to the top of the IME, whereas Keyboard.height includes the bottom system nav bar (~45dp)
  const effectiveKeyboardPad =
    keyboardHeight > 0 ? (alreadyShrunk >= 40 ? 0 : keyboardHeight) : 0;

  useEffect(() => {
    if (visible) {
      setIsRendered(true);
      isClosingRef.current = false;
      scrollOffsetY.current = 0;
      translateY.setValue(fullHeight);
      Animated.spring(translateY, {
        toValue: 0,
        damping: 26,
        stiffness: 280,
        mass: 0.9,
        useNativeDriver: USE_NATIVE_ANIMATION,
      }).start();
    } else {
      replyingToRef.current = null;
      setReplyingTo(null);
      setIsRendered(false);
    }
    // Only run when `visible` changes so keyboard resize (`fullHeight`) never resets the sheet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleSelectReply = useCallback((target: PostComment) => {
    replyingToRef.current = target;
    setReplyingTo(target);
    setTimeout(() => {
      inputRef.current?.focus?.();
    }, 50);
  }, []);

  const handleCancelReply = () => {
    replyingToRef.current = null;
    setReplyingTo(null);
  };

  const handleSend = () => {
    const textToSend = textRef.current.trim();
    if (!textToSend) return;

    const hadKeyboardOpen = keyboardHeight > 0 || Boolean(inputRef.current?.isFocused?.());
    if (hadKeyboardOpen) {
      keepFocusUntilRef.current = Date.now() + 500;
    }

    // Synchronously clear ref & controlled value (just like Chat/Messages) so rapid consecutive comments never wait
    textRef.current = '';
    onChangeCommentText('');

    const activeTarget = replyingToRef.current || replyingTo;
    const parentId = activeTarget?.id || null;
    replyingToRef.current = null;
    setReplyingTo(null);

    onSubmitComment(parentId, textToSend);

    if (!parentId && scrollOffsetY.current > 4) {
      requestAnimationFrame(() => {
        scrollViewRef.current?.scrollTo?.({ y: 0, animated: false });
      });
    }

    if (hadKeyboardOpen) {
      requestAnimationFrame(() => {
        inputRef.current?.focus?.();
      });
    }
  };

  const closeWithSlideDown = () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    Keyboard.dismiss();
    setKeyboardHeight(0);

    Animated.timing(translateY, {
      toValue: fullHeight,
      duration: 165,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_ANIMATION,
    }).start(() => {
      setIsRendered(false);
      onClose();
    });
  };

  const snapBackToTop = () => {
    if (isClosingRef.current) return;
    Animated.spring(translateY, {
      toValue: 0,
      damping: 26,
      stiffness: 280,
      mass: 0.9,
      useNativeDriver: USE_NATIVE_ANIMATION,
    }).start();
  };

  // PanResponder for the top handle bar & header (always draggable downward)
  const headerPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderGrant: () => {
        Keyboard.dismiss();
      },
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          translateY.setValue(gs.dy);
        } else {
          translateY.setValue(0);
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

  // PanResponder for the body/ScrollView: captures downward drag when scrolled near top
  const bodyPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, gs) => {
        const isAtTop = scrollOffsetY.current <= 8;
        const isPullingDown =
          gs.dy > 6 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.1;
        return isAtTop && isPullingDown;
      },
      onPanResponderGrant: () => {
        Keyboard.dismiss();
      },
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          translateY.setValue(gs.dy);
        } else {
          translateY.setValue(0);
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

  // Empty Area PanResponder: always captures downward drag on empty space to close sheet
  const emptyAreaPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderGrant: () => {
        Keyboard.dismiss();
      },
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          translateY.setValue(gs.dy);
        } else {
          translateY.setValue(0);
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

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    scrollOffsetY.current = y <= 6 ? 0 : y;
    // In iOS/mobile web overscroll bounce (y < -55), also trigger dismiss
    if (y < -65) {
      closeWithSlideDown();
    }
  };

  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    scrollOffsetY.current = y <= 6 ? 0 : y;
  };

  const closeWithSlideDownRef = useRef(closeWithSlideDown);
  useEffect(() => {
    closeWithSlideDownRef.current = closeWithSlideDown;
  });

  useEffect(() => {
    if (Platform.OS !== 'android' || !visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeWithSlideDownRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  if (!visible && !isRendered) {
    return null;
  }

  return (
    <RootOverlayPortal>
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0) {
            setContainerHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
            setMaxContainerHeight((prev) => (h > prev ? h : prev));
          }
        }}>
        {/* GPU-accelerated dimmed backdrop */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: '#000000',
              opacity: backdropOpacity,
            },
          ]}
        />

        {/* Tap top dimmed area behind sheet to dismiss */}
        <Pressable
          onPress={closeWithSlideDown}
          style={StyleSheet.absoluteFill}
        />

        {/* GPU-accelerated Facebook-style Bottom Sheet (native transform translateY -> 60/120fps) */}
        <Animated.View
          style={{
            flex: 1,
            width: '100%',
            maxWidth: 720,
            alignSelf: 'center',
            marginTop: topSafe + 8,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            backgroundColor: isDark ? '#242526' : '#ffffff',
            overflow: 'hidden',
            transform: [{ translateY }],
          }}>
          <View
            style={{
              flex: 1,
              width: '100%',
              backgroundColor: isDark ? '#242526' : '#ffffff',
              overflow: 'hidden',
            }}>
            {/* 1. Top Handle Bar + Header */}
            <View
              {...headerPanResponder.panHandlers}
              style={{
                paddingTop: 6,
                borderBottomWidth: 1,
                borderBottomColor: isDark ? '#393a3b' : '#f0f2f5',
                backgroundColor: isDark ? '#242526' : '#ffffff',
                cursor: 'grab' as any,
              }}
              className="w-full select-none">
              {/* Center Drag Bar Pill */}
              <Pressable
                onPress={closeWithSlideDown}
                className="w-full items-center pt-2 pb-1 active:opacity-75">
                <View
                  style={{
                    width: 40,
                    height: 4.5,
                    borderRadius: 999,
                    backgroundColor: isDark ? '#4e4f50' : '#bcc0c4',
                  }}
                />
              </Pressable>

              {/* Sheet Header Row with Back Button, Title, Badge & Close Button */}
              <View className="flex-row items-center justify-between px-4 pt-1 pb-3">
                <View className="flex-row items-center gap-2">
                  <Pressable
                    onPress={closeWithSlideDown}
                    hitSlop={8}
                    className="h-8 w-8 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] items-center justify-center active:opacity-70">
                    <AppIcon
                      android="arrow_back"
                      ios="chevron.left"
                      size={18}
                      weight="bold"
                      color={isDark ? '#e4e6eb' : '#050505'}
                    />
                  </Pressable>
                  <Text className="text-[17px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                    {locale === 'bn' ? 'মন্তব্যসমূহ' : 'Comments'}
                  </Text>
                  <View className="px-2.5 py-0.5 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c]">
                    <Text className="text-[12px] font-bold text-[#65676b] dark:text-[#b0b3b8]">
                      {commentCount}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={closeWithSlideDown}
                  hitSlop={8}
                  className="h-8 w-8 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] items-center justify-center active:opacity-70">
                  <AppIcon
                    android="close"
                    ios="xmark"
                    size={16}
                    weight="bold"
                    color={isDark ? '#e4e6eb' : '#050505'}
                  />
                </Pressable>
              </View>
            </View>

            {/* 2. Scrollable Comments List (Zero scroll when comments don't fill the screen) */}
            <View
              {...bodyPanResponder.panHandlers}
              style={{ flex: 1, minHeight: 0 }}>
              <ScrollView
                ref={scrollViewRef}
                style={{ flex: 1 }}
                contentContainerStyle={{
                  paddingHorizontal: 16,
                  paddingTop: 12,
                  paddingBottom: 8,
                  flexGrow: 1,
                }}
                overScrollMode="never"
                bounces={false}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={true}
                scrollEventThrottle={16}
                onScroll={handleScroll}
                onScrollEndDrag={handleScrollEnd}
                onMomentumScrollEnd={handleScrollEnd}>
                {duaRefData ? (
                  <PinnedDuaReferenceCard
                    structuredRefs={duaRefData.structuredRefs}
                    virtueText={duaRefData.virtueText}
                    fallbackText={duaRefData.fallbackText}
                    locale={locale}
                    isDark={isDark}
                  />
                ) : null}

                {isLoadingComments && comments.length === 0 ? (
                  <View className="gap-4 py-2">
                    {[1, 2, 3, 4].map((i) => (
                      <View key={i} className="flex-row items-start gap-3">
                        <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                        <View className="flex-1 pt-0.5 gap-2">
                          <View className="flex-row items-center gap-2">
                            <Skeleton className="h-3 w-24 rounded-md" />
                            <Skeleton className="h-2.5 w-8 rounded-md" />
                          </View>
                          <Skeleton className="h-3 w-4/5 rounded-md" />
                        </View>
                      </View>
                    ))}
                  </View>
                ) : comments.length === 0 ? (
                  <View
                    {...emptyAreaPanResponder.panHandlers}
                    style={{ flex: 1 }}
                    className="py-6 items-center justify-center px-6">
                    <EmptyCommentsIllustration isDark={isDark} />
                    <Text className="text-[17px] font-bold text-[#050505] dark:text-[#e4e6eb] text-center">
                      {locale === 'bn'
                        ? 'এখনো কোনো মন্তব্য নেই'
                        : 'No comments yet'}
                    </Text>
                    <Text className="text-[13.5px] text-[#65676b] dark:text-[#b0b3b8] text-center mt-1.5 max-w-[280px] leading-[19px]">
                      {locale === 'bn'
                        ? 'আলোচনা শুরু করতে নিচের বক্সে প্রথম মন্তব্যটি লিখুন।'
                        : 'Be the first to start the conversation by writing a comment below.'}
                    </Text>
                  </View>
                ) : (
                  <View style={{ flex: 1 }}>
                    <View className="gap-3.5 pb-2">
                      {comments.map((c) => (
                        <CommentTreeItem
                          key={c.id}
                          comment={c}
                          locale={locale}
                          isDark={isDark}
                          depth={0}
                          activeReplyId={replyingTo?.id || null}
                          onSelectReply={handleSelectReply}
                        />
                      ))}
                    </View>

                    {/* Empty space below comments: touching and swiping down here dismisses the sheet smoothly */}
                    <View
                      {...emptyAreaPanResponder.panHandlers}
                      style={{
                        flex: 1,
                        width: '100%',
                      }}
                      onTouchStart={() => {
                        Keyboard.dismiss();
                      }}
                    />
                  </View>
                )}
              </ScrollView>
            </View>

            {/* 3. Fixed Bottom Add Comment / Reply Input Bar with Keyboard Support */}
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View
                style={{
                  borderTopWidth: 1,
                  borderTopColor: isDark ? '#393a3b' : '#f0f2f5',
                  backgroundColor: isDark ? '#242526' : '#ffffff',
                  paddingBottom:
                    Platform.OS === 'android'
                      ? keyboardHeight > 0
                        ? effectiveKeyboardPad > 0
                          ? effectiveKeyboardPad + 4
                          : 4
                        : bottomSafe
                      : bottomSafe,
                }}>
                  {replyingTo && (
                    <View
                      style={{
                        borderBottomWidth: 1,
                        borderBottomColor: isDark ? '#393a3b' : '#f0f2f5',
                      }}
                      className="px-4 py-2 flex-row items-center justify-between bg-[#f0f2f5] dark:bg-[#1e1f20]">
                      <View className="flex-row items-center gap-1.5 flex-1 pr-2">
                        <AppIcon
                          android="reply"
                          size={15}
                          color={isDark ? '#4599FF' : '#0866FF'}
                        />
                        <Text
                          numberOfLines={1}
                          className="text-[12.5px] text-[#65676b] dark:text-[#b0b3b8] flex-1">
                          {locale === 'bn' ? 'রিপ্লাই দিচ্ছেন ' : 'Replying to '}
                          <Text className="font-bold text-[#050505] dark:text-[#e4e6eb]">
                            {replyingTo.author?.name || 'User'}
                          </Text>
                        </Text>
                      </View>
                      <Pressable
                        onPress={handleCancelReply}
                        hitSlop={8}
                        className="h-6 w-6 rounded-full bg-white dark:bg-[#3a3b3c] items-center justify-center active:opacity-70">
                        <AppIcon
                          android="close"
                          size={14}
                          color={isDark ? '#b0b3b8' : '#65676b'}
                        />
                      </Pressable>
                    </View>
                  )}

                  <View
                    style={{
                      paddingHorizontal: 14,
                      paddingTop: 10,
                      paddingBottom: 6,
                      flexDirection: 'row',
                      alignItems: 'flex-end',
                      gap: 10,
                    }}>
                    <View className="pb-0.5">
                      <UserAvatar
                        avatarUrl={normalizeMediaUrl(
                          user?.avatarUrl || (user as any)?.avatar
                        )}
                        name={user?.name || 'User'}
                        size="sm"
                      />
                    </View>
                    <TextInput
                      ref={inputRef}
                      value={commentText}
                      onChangeText={(val) => {
                        textRef.current = val;
                        onChangeCommentText(val);
                      }}
                      onBlur={() => {
                        if (Date.now() < keepFocusUntilRef.current) {
                          requestAnimationFrame(() => {
                            inputRef.current?.focus?.();
                          });
                        }
                      }}
                      multiline
                      maxLength={2000}
                      onKeyPress={(e: any) => {
                        if (
                          Platform.OS === 'web' &&
                          e.nativeEvent?.key === 'Enter' &&
                          !e.nativeEvent?.shiftKey
                        ) {
                          e.preventDefault?.();
                          handleSend();
                        }
                      }}
                      onSubmitEditing={handleSend}
                      returnKeyType="send"
                      enablesReturnKeyAutomatically={true}
                      blurOnSubmit={false}
                      placeholder={
                        replyingTo
                          ? locale === 'bn'
                            ? `${replyingTo.author?.name || 'User'}-কে রিপ্লাই লিখুন...`
                            : `Reply to ${replyingTo.author?.name || 'User'}...`
                          : locale === 'bn'
                            ? 'একটি মন্তব্য লিখুন...'
                            : 'Write a comment...'
                      }
                      placeholderTextColor={isDark ? '#8a8d91' : '#8c9099'}
                      className="flex-1 max-h-28 min-h-[42px] rounded-2xl bg-[#f0f2f5] dark:bg-[#3a3b3c] border border-[#e4e6eb] dark:border-[#4e5052] px-4 py-2.5 text-[14px] text-[#050505] dark:text-[#e4e6eb]"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        locale === 'bn' ? 'কমেন্ট পাঠান' : 'Send comment'
                      }
                      onPressIn={() => {
                        if (keyboardHeight > 0 || inputRef.current?.isFocused?.()) {
                          keepFocusUntilRef.current = Date.now() + 500;
                        }
                        inputRef.current?.focus?.();
                      }}
                      onPress={handleSend}
                      {...(Platform.OS === 'web'
                        ? {
                            onMouseDown: (e: any) => {
                              e?.preventDefault?.();
                            },
                          }
                        : {})}
                      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: commentText.trim()
                          ? '#0866FF'
                          : isDark
                            ? '#3a3b3c'
                            : '#e4e6eb',
                      }}>
                      <AppIcon
                        android="send"
                        ios="paperplane.fill"
                        size={17}
                        color={
                          commentText.trim()
                            ? '#ffffff'
                            : isDark
                              ? '#707275'
                              : '#9ca3af'
                        }
                      />
                    </Pressable>
                  </View>
                </View>
            </KeyboardAvoidingView>
          </View>
        </Animated.View>
      </View>
    </RootOverlayPortal>
  );
}
