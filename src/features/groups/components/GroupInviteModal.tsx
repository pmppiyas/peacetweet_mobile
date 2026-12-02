import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi } from '@/providers/UiProvider';
import { AppIcon } from '@/components/ui/Icon';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { friendsApi } from '@/features/friends/api/friends.api';
import { FriendItem } from '@/features/friends/types/friends.types';
import { groupsApi } from '../api/groups.api';
import { GroupItem, GroupMemberItem } from '../types/groups.types';

export interface GroupInviteModalProps {
  visible: boolean;
  onClose: () => void;
  group: GroupItem;
  members?: GroupMemberItem[];
}

export function GroupInviteModal({
  visible,
  onClose,
  group,
  members = [],
}: GroupInviteModalProps) {
  const { locale, theme, isUserOnline } = useUi();
  const isDark = theme === 'dark';
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const [isRendered, setIsRendered] = useState(visible);
  const isRenderedRef = useRef(visible);
  isRenderedRef.current = isRendered;
  const fullHeight = windowHeight || 600;
  const fullHeightRef = useRef(fullHeight);
  fullHeightRef.current = fullHeight;
  const translateY = useRef(new Animated.Value(fullHeight)).current;
  const isClosingRef = useRef(false);

  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const [alreadyMemberIds, setAlreadyMemberIds] = useState<Set<string>>(
    () => new Set()
  );
  const [sendingIds, setSendingIds] = useState<Set<string>>(() => new Set());
  const [copiedLink, setCopiedLink] = useState(false);

  const groupShareUrl = `https://www.peacetweet.com/groups/${group.slug || group.id}`;

  const memberIdsSet = useMemo(() => {
    const next = new Set<string>(alreadyMemberIds);
    for (const m of members) {
      if (m.user?.id) next.add(m.user.id);
    }
    return next;
  }, [members, alreadyMemberIds]);

  const loadInviteData = useCallback(async () => {
    if (!group?.id) return;
    setIsLoadingFriends(true);
    try {
      const [friendsRes, sentUserIds] = await Promise.all([
        friendsApi.getFriends({ limit: 100 }).catch(() => ({
          items: [] as FriendItem[],
        })),
        groupsApi.getSentGroupInvites(group.id).catch(() => [] as string[]),
      ]);
      setFriends(friendsRes.items || []);
      setSentIds(new Set(sentUserIds));
    } finally {
      setIsLoadingFriends(false);
    }
  }, [group?.id]);

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, fullHeight],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  useEffect(() => {
    const targetH = fullHeightRef.current;
    if (visible) {
      setIsRendered(true);
      isClosingRef.current = false;
      setSearchQuery('');
      setCopiedLink(false);
      loadInviteData();
      translateY.setValue(targetH);
      Animated.timing(translateY, {
        toValue: 0,
        duration: 215,
        useNativeDriver: false,
      }).start();
    } else if (isRenderedRef.current && !isClosingRef.current) {
      isClosingRef.current = true;
      Animated.timing(translateY, {
        toValue: targetH,
        duration: 170,
        useNativeDriver: false,
      }).start(() => {
        isClosingRef.current = false;
        setIsRendered(false);
      });
    }
    // Only trigger slide animation on `visible` transitions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const closeWithSlideDown = () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    Animated.timing(translateY, {
      toValue: fullHeightRef.current,
      duration: 175,
      useNativeDriver: false,
    }).start(() => {
      isClosingRef.current = false;
      setIsRendered(false);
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

  const dragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        gs.dy > 5 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        gs.dy > 5 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        translateY.setValue(gs.dy > 0 ? gs.dy : 0);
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

  const handleCopyLink = async () => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        (navigator as any).clipboard?.writeText
      ) {
        await (navigator as any).clipboard.writeText(groupShareUrl);
      } else {
        await Share.share({
          message: groupShareUrl,
          url: groupShareUrl,
        });
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const handleShareLink = async () => {
    try {
      await Share.share({
        message:
          locale === 'bn'
            ? `"${group.name}" গ্রুপে যোগ দিন — ${groupShareUrl}`
            : `Join "${group.name}" on PeaceTweet — ${groupShareUrl}`,
        url: groupShareUrl,
      });
    } catch {}
  };

  const handleSendInvite = async (friendUserId: string) => {
    if (
      !group?.id ||
      !friendUserId ||
      sendingIds.has(friendUserId) ||
      sentIds.has(friendUserId) ||
      memberIdsSet.has(friendUserId)
    ) {
      return;
    }

    setSendingIds((prev) => {
      const next = new Set(prev);
      next.add(friendUserId);
      return next;
    });

    try {
      const res = await groupsApi.inviteToGroup(group.id, friendUserId);
      if (res?.alreadyMember) {
        setAlreadyMemberIds((prev) => {
          const next = new Set(prev);
          next.add(friendUserId);
          return next;
        });
      } else {
        setSentIds((prev) => {
          const next = new Set(prev);
          next.add(friendUserId);
          return next;
        });
      }
    } catch {
      // Silent graceful handling matching group screen rules
    } finally {
      setSendingIds((prev) => {
        const next = new Set(prev);
        next.delete(friendUserId);
        return next;
      });
    }
  };

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter((item) => {
      const name = (item.user?.name || '').toLowerCase();
      const username = (item.user?.username || '').toLowerCase();
      return name.includes(q) || username.includes(q);
    });
  }, [friends, searchQuery]);

  if (!visible && !isRendered) return null;

  const bottomPadding = Math.max(
    insets.bottom + 14,
    Platform.OS === 'ios' ? 32 : 20
  );

  return (
    <Modal
      visible={visible || isRendered}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={closeWithSlideDown}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: 'transparent',
          justifyContent: 'flex-end',
        }}
      >
        {/* Backdrop */}
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.45)',
            opacity: backdropOpacity,
          }}
        >
          <Pressable
            style={{ flex: 1, width: '100%', height: '100%' }}
            onPress={closeWithSlideDown}
          />
        </Animated.View>

        {/* Bottom Sheet */}
        <Animated.View
          style={{
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            transform: [{ translateY }],
          }}
        >
          <View
            style={{
              width: '100%',
              backgroundColor: isDark ? '#242526' : '#ffffff',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              overflow: 'hidden',
              borderTopWidth: 1,
              borderColor: isDark ? '#393a3b' : '#e4e6eb',
              paddingBottom: bottomPadding,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: -4 },
              shadowOpacity: isDark ? 0.35 : 0.1,
              shadowRadius: 16,
              elevation: 20,
            }}
          >
            {/* Drag Handle & Header */}
            <View
              {...dragPanResponder.panHandlers}
              className="w-full select-none"
              style={{ cursor: 'grab' as any }}
            >
              <Pressable
                onPress={closeWithSlideDown}
                className="w-full items-center pt-3 pb-1.5 active:opacity-75"
              >
                <View
                  style={{
                    width: 44,
                    height: 5,
                    borderRadius: 999,
                    backgroundColor: isDark ? '#5a5b5c' : '#bcc0c4',
                  }}
                />
              </Pressable>

              <View className="flex-row items-center justify-between px-4 pb-3 border-b border-[#e4e6eb] dark:border-[#393a3b]">
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  <View
                    style={{
                      backgroundColor: isDark
                        ? 'rgba(8, 102, 255, 0.18)'
                        : '#e7f1ff',
                    }}
                    className="h-10 w-10 rounded-full items-center justify-center shrink-0"
                  >
                    <AppIcon
                      android="person_add"
                      ios="person.badge.plus"
                      size={20}
                      color={isDark ? '#60a5fa' : '#0866FF'}
                    />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-[17px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                      {locale === 'bn'
                        ? 'গ্রুপে আমন্ত্রণ জানান'
                        : 'Invite to Group'}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-[12.5px] text-[#65676b] dark:text-[#b0b3b8]"
                    >
                      {group.name}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={closeWithSlideDown}
                  hitSlop={6}
                  className="h-9 w-9 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] items-center justify-center active:opacity-75"
                >
                  <AppIcon
                    android="close"
                    ios="xmark"
                    size={19}
                    color={isDark ? '#e4e6eb' : '#050505'}
                  />
                </Pressable>
              </View>
            </View>

            {/* Share Link Section */}
            <View className="px-4 pt-3.5 pb-3 border-b border-[#f0f2f5] dark:border-[#393a3b]">
              <Text className="text-[12px] font-bold text-[#65676b] dark:text-[#b0b3b8] uppercase tracking-wider mb-2">
                {locale === 'bn' ? 'গ্রুপ লিংক শেয়ার করুন' : 'Share Group Link'}
              </Text>
              <View className="rounded-2xl bg-[#f0f2f5] dark:bg-[#1e1f20] px-3.5 py-2.5 flex-row items-center gap-2 mb-2.5">
                <AppIcon
                  android="link"
                  ios="link"
                  size={17}
                  color={isDark ? '#b0b3b8' : '#65676b'}
                />
                <Text
                  numberOfLines={1}
                  className="flex-1 text-[13px] font-medium text-[#050505] dark:text-[#e4e6eb]"
                >
                  {groupShareUrl}
                </Text>
              </View>

              <View className="flex-row items-center gap-2.5">
                <Pressable
                  onPress={handleCopyLink}
                  style={{
                    backgroundColor: copiedLink
                      ? isDark
                        ? 'rgba(5, 150, 105, 0.2)'
                        : '#ecfdf5'
                      : isDark
                        ? '#3a3b3c'
                        : '#e6e9ef',
                  }}
                  className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 active:opacity-80"
                >
                  <AppIcon
                    android={copiedLink ? 'check_circle' : 'content_copy'}
                    ios={copiedLink ? 'checkmark.circle.fill' : 'doc.on.doc'}
                    size={16}
                    color={
                      copiedLink
                        ? '#059669'
                        : isDark
                          ? '#e4e6eb'
                          : '#050505'
                    }
                  />
                  <Text
                    style={{
                      color: copiedLink
                        ? '#059669'
                        : isDark
                          ? '#e4e6eb'
                          : '#050505',
                    }}
                    className="text-[13.5px] font-bold"
                  >
                    {copiedLink
                      ? locale === 'bn'
                        ? 'কপি হয়েছে!'
                        : 'Copied!'
                      : locale === 'bn'
                        ? 'লিংক কপি'
                        : 'Copy Link'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleShareLink}
                  style={{
                    backgroundColor: isDark
                      ? 'rgba(8, 102, 255, 0.18)'
                      : '#e7f1ff',
                    borderWidth: 1,
                    borderColor: isDark
                      ? 'rgba(76, 151, 255, 0.35)'
                      : '#c2dcff',
                  }}
                  className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 active:opacity-85"
                >
                  <AppIcon
                    android="share"
                    ios="square.and.arrow.up"
                    size={16}
                    color={isDark ? '#60a5fa' : '#0866FF'}
                  />
                  <Text
                    style={{ color: isDark ? '#60a5fa' : '#0866FF' }}
                    className="text-[13.5px] font-bold"
                  >
                    {locale === 'bn' ? 'শেয়ার লিংক' : 'Share Link'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Friends List Section */}
            <View className="px-4 pt-3">
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-[12px] font-bold text-[#65676b] dark:text-[#b0b3b8] uppercase tracking-wider">
                  {locale === 'bn' ? 'বন্ধুদের পাঠান' : 'Send to Friends'}
                </Text>
                {!isLoadingFriends && friends.length > 0 ? (
                  <Text className="text-[12px] font-semibold text-[#65676b] dark:text-[#b0b3b8]">
                    {friends.length}
                  </Text>
                ) : null}
              </View>

              {!isLoadingFriends && friends.length > 0 ? (
                <View className="flex-row items-center gap-2 rounded-xl bg-[#f0f2f5] dark:bg-[#1e1f20] px-3 py-2 mb-2.5">
                  <AppIcon
                    android="search"
                    ios="magnifyingglass"
                    size={17}
                    color={isDark ? '#b0b3b8' : '#65676b'}
                  />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder={
                      locale === 'bn'
                        ? 'বন্ধুর নাম বা ইউজারনেম খুঁজুন...'
                        : 'Search friends...'
                    }
                    placeholderTextColor={isDark ? '#8a8d91' : '#8e8e93'}
                    className="flex-1 text-[14px] text-[#050505] dark:text-[#e4e6eb] p-0"
                  />
                  {searchQuery.length > 0 ? (
                    <Pressable onPress={() => setSearchQuery('')} hitSlop={6}>
                      <AppIcon
                        android="close"
                        ios="xmark.circle.fill"
                        size={16}
                        color={isDark ? '#b0b3b8' : '#65676b'}
                      />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {isLoadingFriends ? (
                <View className="gap-3 py-2">
                  {[0, 1, 2].map((idx) => (
                    <View key={idx} className="flex-row items-center gap-3">
                      <Skeleton className="h-11 w-11 rounded-full" />
                      <View className="flex-1 gap-1.5">
                        <Skeleton className="h-4 w-36 rounded-md" />
                        <Skeleton className="h-3 w-24 rounded-md" />
                      </View>
                      <Skeleton className="h-8 w-16 rounded-xl" />
                    </View>
                  ))}
                </View>
              ) : friends.length === 0 ? (
                <View className="py-6 items-center gap-2">
                  <View className="h-12 w-12 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] items-center justify-center">
                    <AppIcon
                      android="group"
                      ios="person.2"
                      size={22}
                      color={isDark ? '#b0b3b8' : '#65676b'}
                    />
                  </View>
                  <Text className="text-[14px] font-bold text-[#050505] dark:text-[#e4e6eb] text-center">
                    {locale === 'bn'
                      ? 'এখনো কোনো বন্ধু নেই'
                      : 'No Friends Found'}
                  </Text>
                  <Text className="text-[12.5px] text-[#65676b] dark:text-[#b0b3b8] text-center px-4">
                    {locale === 'bn'
                      ? 'উপরের লিংক কপি বা শেয়ার করে যেকোনো বন্ধুকে এই গ্রুপে আমন্ত্রণ জানাতে পারেন।'
                      : 'Share or copy the group link above to invite people to join.'}
                  </Text>
                </View>
              ) : filteredFriends.length === 0 ? (
                <View className="py-6 items-center">
                  <Text className="text-[13.5px] text-[#65676b] dark:text-[#b0b3b8]">
                    {locale === 'bn'
                      ? 'কোনো বন্ধু খুঁজে পাওয়া যায়নি'
                      : 'No matching friends found'}
                  </Text>
                </View>
              ) : (
                <ScrollView
                  style={{ maxHeight: 280 }}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View className="gap-2 pb-1">
                    {filteredFriends.map((friend) => {
                      const fUser = friend.user;
                      const fid = fUser?.id || friend.friendId || friend.id;
                      if (!fid) return null;

                      const isAlreadyMember = memberIdsSet.has(fid);
                      const isSent = sentIds.has(fid);
                      const isSending = sendingIds.has(fid);

                      return (
                        <View
                          key={fid}
                          className="flex-row items-center justify-between gap-3 py-1.5"
                        >
                          <View className="flex-row items-center gap-3 flex-1 min-w-0">
                            <UserAvatar
                              avatarUrl={fUser?.avatar}
                              name={fUser?.name || 'User'}
                              isOnline={isUserOnline(fid)}
                              size="md"
                              sizePx={44}
                            />
                            <View className="flex-1 min-w-0">
                              <Text
                                numberOfLines={1}
                                className="text-[14.5px] font-bold text-[#050505] dark:text-[#e4e6eb]"
                              >
                                {fUser?.name || 'User'}
                              </Text>
                              <Text
                                numberOfLines={1}
                                className="text-[12.5px] text-[#65676b] dark:text-[#b0b3b8]"
                              >
                                @{fUser?.username || 'user'}
                              </Text>
                            </View>
                          </View>

                          {isAlreadyMember ? (
                            <View className="rounded-xl bg-[#f0f2f5] dark:bg-[#3a3b3c] px-3 py-1.5 shrink-0">
                              <Text className="text-[12.5px] font-bold text-[#65676b] dark:text-[#b0b3b8]">
                                {locale === 'bn' ? 'সদস্য' : 'Member'}
                              </Text>
                            </View>
                          ) : isSent ? (
                            <View
                              style={{
                                backgroundColor: isDark
                                  ? 'rgba(5, 150, 105, 0.18)'
                                  : '#ecfdf5',
                              }}
                              className="flex-row items-center gap-1 rounded-xl px-3 py-1.5 shrink-0"
                            >
                              <AppIcon
                                android="check"
                                ios="checkmark"
                                size={14}
                                color="#059669"
                              />
                              <Text className="text-[12.5px] font-bold text-emerald-700 dark:text-emerald-400">
                                {locale === 'bn' ? 'পাঠানো হয়েছে' : 'Sent'}
                              </Text>
                            </View>
                          ) : (
                            <Pressable
                              disabled={isSending}
                              onPress={() => handleSendInvite(fid)}
                              style={{
                                backgroundColor: isDark
                                  ? 'rgba(8, 102, 255, 0.18)'
                                  : '#e7f1ff',
                                borderWidth: 1,
                                borderColor: isDark
                                  ? 'rgba(76, 151, 255, 0.35)'
                                  : '#c2dcff',
                              }}
                              className="flex-row items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 min-w-[74px] shrink-0 active:opacity-80"
                            >
                              {isSending ? (
                                <ActivityIndicator
                                  size="small"
                                  color={isDark ? '#60a5fa' : '#0866FF'}
                                />
                              ) : (
                                <>
                                  <AppIcon
                                    android="send"
                                    ios="paperplane.fill"
                                    size={13}
                                    color={isDark ? '#60a5fa' : '#0866FF'}
                                  />
                                  <Text
                                    style={{
                                      color: isDark ? '#60a5fa' : '#0866FF',
                                    }}
                                    className="text-[13px] font-bold"
                                  >
                                    {locale === 'bn' ? 'পাঠান' : 'Send'}
                                  </Text>
                                </>
                              )}
                            </Pressable>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              )}
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
