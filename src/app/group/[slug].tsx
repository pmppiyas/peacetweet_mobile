import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { AppIcon } from '@/components/ui/Icon';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { RootOverlayPortal } from '@/components/ui/RootOverlayPortal';
import { Skeleton } from '@/components/ui/Skeleton';
import { FeedPostCard } from '@/features/feed/components/FeedPostCard';
import { FeedItem } from '@/features/feed/types/feed.types';
import {
  mergeUpdatedFeedItem,
  subscribeToPostDeleted,
  subscribeToPostUpdated,
  subscribeToPostStatsUpdated,
} from '@/features/feed/api/feed.api';
import {
  groupsApi,
  subscribeToGroupPostCreated,
} from '@/features/groups/api/groups.api';
import { GroupInviteModal } from '@/features/groups/components/GroupInviteModal';
import {
  GroupItem,
  GroupMemberItem,
  GroupMembershipStatus,
} from '@/features/groups/types/groups.types';
import { normalizeMediaUrl } from '@/features/uploads/api/uploads.api';
import { queryCache } from '@/lib/cache/queryCache';

function isGroupMemberStatus(status?: GroupMembershipStatus | null): boolean {
  return (
    status === 'OWNER' ||
    status === 'ADMIN' ||
    status === 'MODERATOR' ||
    status === 'MEMBER'
  );
}

function getCachedGroup(slugOrId: string): GroupItem | null {
  if (!slugOrId) return null;
  return (
    queryCache.get<GroupItem>(`group:detail:${slugOrId}`) ||
    queryCache.get<GroupItem>(`group:detail:${slugOrId.toLowerCase()}`) ||
    null
  );
}

export default function GroupDetailScreen() {
  const params = useLocalSearchParams<{ slug: string }>();
  const slugParam = (params.slug || '').toString().trim();

  const insets = useSafeAreaInsets();
  const {
    locale,
    theme,
    openComposer,
    isUserOnline,
    isUploadingPost,
    postUploadType,
    isPostUploadSuccess,
    uploadingGroupId,
  } = useUi();
  const { isAuthenticated, user: currentUser } = useAuth();
  const isDark = theme === 'dark';

  const initialCached = getCachedGroup(slugParam);

  const [group, setGroup] = useState<GroupItem | null>(initialCached);
  const [hasViewerMembership, setHasViewerMembership] = useState<boolean>(() =>
    Boolean(initialCached?.membership)
  );
  const [isLoadingGroup, setIsLoadingGroup] = useState<boolean>(
    () => !initialCached
  );
  const [notFound, setNotFound] = useState(false);

  const [posts, setPosts] = useState<FeedItem[]>([]);
  const postsRef = useRef<FeedItem[]>(posts);
  postsRef.current = posts;
  const [isPostsLoading, setIsPostsLoading] = useState(false);
  const [members, setMembers] = useState<GroupMemberItem[]>([]);
  const [isMembersLoading, setIsMembersLoading] = useState(false);

  const [isActionLoading, setIsActionLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Right-side 3-dot drawer state (Menu & Members view matching ProfileView)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerSection, setDrawerSection] = useState<'menu' | 'members'>(
    'menu'
  );
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [slideAnim] = useState(() => new Animated.Value(380));
  const [backdropAnim] = useState(() => new Animated.Value(0));
  const [uploadProgressAnim] = useState(() => new Animated.Value(0));

  const isGroupUploading =
    Boolean(group?.id) && uploadingGroupId === group?.id && isUploadingPost;
  const isGroupUploadSuccess =
    Boolean(group?.id) && uploadingGroupId === group?.id && isPostUploadSuccess;
  const showPostingIndicator = isGroupUploading || isGroupUploadSuccess;

  useEffect(() => {
    if (isGroupUploading) {
      uploadProgressAnim.setValue(0);
      const loop = Animated.loop(
        Animated.timing(uploadProgressAnim, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: false,
        })
      );
      loop.start();
      return () => {
        loop.stop();
      };
    }
    if (isGroupUploadSuccess) {
      Animated.timing(uploadProgressAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver: false,
      }).start();
    } else {
      uploadProgressAnim.setValue(0);
    }
  }, [isGroupUploading, isGroupUploadSuccess, uploadProgressAnim]);

  const membershipStatus: GroupMembershipStatus =
    group?.membership?.status || 'NONE';
  const isMember = isGroupMemberStatus(membershipStatus);

  const topInsetPadding =
    Platform.OS === 'android' ? Math.max(22, insets.top - 14) : insets.top;
  const bottomInsetPadding =
    Platform.OS === 'android' ? Math.max(8, insets.bottom - 17) : insets.bottom;

  const openDrawer = useCallback(
    (section: 'menu' | 'members' = 'menu') => {
      setDrawerSection(section);
      setIsDrawerOpen(true);
      slideAnim.setValue(380);
      backdropAnim.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 210,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 210,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();
    },
    [slideAnim, backdropAnim]
  );

  const closeDrawer = useCallback(
    (afterClose?: () => void) => {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 380,
          duration: 170,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 170,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start(() => {
        setIsDrawerOpen(false);
        afterClose?.();
      });
    },
    [slideAnim, backdropAnim]
  );

  useEffect(() => {
    if (!isDrawerOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (drawerSection === 'members') {
        setDrawerSection('menu');
        return true;
      }
      closeDrawer();
      return true;
    });
    return () => sub.remove();
  }, [isDrawerOpen, drawerSection, closeDrawer]);

  const loadGroupFeedAndMembers = useCallback(async (groupId: string) => {
    setIsPostsLoading(true);
    setIsMembersLoading(true);
    try {
      const [postsRes, membersRes] = await Promise.all([
        groupsApi
          .getGroupPosts(groupId, { limit: 20 })
          .catch(() => ({ items: [] as FeedItem[] })),
        groupsApi
          .getGroupMembers(groupId, { limit: 50 })
          .catch(() => ({ items: [] as GroupMemberItem[] })),
      ]);
      setPosts(postsRes.items || []);
      setMembers(membersRes.items || []);
    } finally {
      setIsPostsLoading(false);
      setIsMembersLoading(false);
    }
  }, []);

  const fetchGroupDetail = useCallback(
    async (silent = false) => {
      if (!slugParam) {
        setNotFound(true);
        setIsLoadingGroup(false);
        return;
      }
      if (!silent) {
        setIsLoadingGroup(true);
      }
      setNotFound(false);

      try {
        const detail = await groupsApi.getGroupDetail(slugParam);
        if (!detail || !detail.id) {
          setNotFound(true);
          return;
        }
        setGroup(detail);
        setHasViewerMembership(true);
        if (detail.slug) {
          queryCache.set(`group:detail:${detail.slug}`, detail);
        }
        queryCache.set(`group:detail:${detail.id}`, detail);

        const canViewContent =
          detail.visibility === 'PUBLIC' ||
          isGroupMemberStatus(detail.membership?.status);
        if (canViewContent) {
          await loadGroupFeedAndMembers(detail.id);
        } else {
          setPosts([]);
          setMembers([]);
        }
      } catch {
        setNotFound(true);
      } finally {
        setIsLoadingGroup(false);
      }
    },
    [slugParam, loadGroupFeedAndMembers]
  );

  useEffect(() => {
    const cached = getCachedGroup(slugParam);
    setGroup(cached);
    setHasViewerMembership(Boolean(cached?.membership));
    setIsLoadingGroup(!cached);
    setNotFound(false);
    setPosts([]);
    setMembers([]);

    if (
      cached?.id &&
      (cached.visibility === 'PUBLIC' ||
        isGroupMemberStatus(cached.membership?.status))
    ) {
      loadGroupFeedAndMembers(cached.id);
    }

    fetchGroupDetail(Boolean(cached));
  }, [slugParam, fetchGroupDetail, loadGroupFeedAndMembers]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/groups');
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchGroupDetail(true);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleShareGroup = async () => {
    if (!group) return;
    const targetSlug = group.slug || group.id;
    try {
      await Share.share({
        message: `${group.name} — https://www.peacetweet.com/groups/${targetSlug}`,
      });
    } catch {}
  };

  const handleOpenInvite = () => {
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    setIsInviteModalOpen(true);
  };

  const handleToggleMembership = async () => {
    if (!group) return;
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    if (membershipStatus === 'OWNER') return;

    setIsActionLoading(true);
    try {
      if (isMember) {
        await groupsApi.leaveGroup(group.id);
        const updatedGroup: GroupItem = {
          ...group,
          memberCount: Math.max(0, (group.memberCount || 0) - 1),
          membership: { status: 'NONE', role: null, requestId: null },
        };
        setGroup(updatedGroup);
        if (updatedGroup.slug) {
          queryCache.set(`group:detail:${updatedGroup.slug}`, updatedGroup);
        }
        queryCache.set(`group:detail:${updatedGroup.id}`, updatedGroup);
        queryCache.invalidate('groups:all');
        queryCache.invalidate('groups:my');

        if (group.visibility === 'PRIVATE') {
          setPosts([]);
          setMembers([]);
        }
      } else if (membershipStatus === 'PENDING') {
        await groupsApi.cancelJoinRequest(group.id);
        const updatedGroup: GroupItem = {
          ...group,
          membership: { status: 'NONE', role: null, requestId: null },
        };
        setGroup(updatedGroup);
        if (updatedGroup.slug) {
          queryCache.set(`group:detail:${updatedGroup.slug}`, updatedGroup);
        }
        queryCache.set(`group:detail:${updatedGroup.id}`, updatedGroup);
        queryCache.invalidate('groups:all');
        queryCache.invalidate('groups:my');
      } else {
        const res = await groupsApi.joinGroup(group.id);
        const nextStatus: GroupMembershipStatus =
          res?.status === 'PENDING'
            ? 'PENDING'
            : res?.status === 'MEMBER'
              ? 'MEMBER'
              : group.visibility === 'PRIVATE'
                ? 'PENDING'
                : 'MEMBER';
        const joinedNow = nextStatus === 'MEMBER';
        const updatedGroup: GroupItem = {
          ...group,
          memberCount: joinedNow
            ? (group.memberCount || 0) + 1
            : group.memberCount || 0,
          membership: {
            status: nextStatus,
            role: joinedNow ? 'MEMBER' : null,
            requestId: null,
          },
        };
        setGroup(updatedGroup);
        if (updatedGroup.slug) {
          queryCache.set(`group:detail:${updatedGroup.slug}`, updatedGroup);
        }
        queryCache.set(`group:detail:${updatedGroup.id}`, updatedGroup);
        queryCache.invalidate('groups:all');
        queryCache.invalidate('groups:my');

        if (joinedNow) {
          loadGroupFeedAndMembers(group.id);
        }
      }
    } catch {
      // Graceful silent fallback
    } finally {
      setIsActionLoading(false);
    }
  };

  useEffect(() => {
    const targetGroupId = group?.id;
    if (!targetGroupId) return;
    return subscribeToGroupPostCreated((gid, createdPost) => {
      if (gid !== targetGroupId || !createdPost?.id) return;
      setPosts((prev) =>
        prev.some((p) => p.id === createdPost.id)
          ? prev
          : [createdPost, ...prev]
      );
      setGroup((prev) =>
        prev
          ? {
              ...prev,
              postCount:
                typeof prev.postCount === 'number'
                  ? prev.postCount + 1
                  : prev.postCount,
            }
          : prev
      );
    });
  }, [group?.id]);

  useEffect(() => {
    const unsubDelete = subscribeToPostDeleted((postId) => {
      const hadPost = postsRef.current.some((p) => p.id === postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      if (hadPost) {
        setGroup((prev) =>
          prev && typeof prev.postCount === 'number'
            ? { ...prev, postCount: Math.max(0, prev.postCount - 1) }
            : prev
        );
      }
    });
    const unsubUpdate = subscribeToPostUpdated((updated) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === updated.id ? mergeUpdatedFeedItem(p, updated) : p
        )
      );
    });
    const unsubStats = subscribeToPostStatsUpdated((sync) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === sync.postId
            ? {
                ...p,
                ...(typeof sync.hasReacted === 'boolean'
                  ? { viewer: { ...p.viewer, hasReacted: sync.hasReacted } }
                  : {}),
                stats: {
                  ...p.stats,
                  ...(typeof sync.reactionCount === 'number'
                    ? { reactionCount: sync.reactionCount }
                    : {}),
                  ...(typeof sync.commentCount === 'number'
                    ? { commentCount: sync.commentCount }
                    : {}),
                },
              }
            : p
        )
      );
    });
    return () => {
      unsubDelete();
      unsubUpdate();
      unsubStats();
    };
  }, []);

  const iconColor = isDark ? '#e4e6eb' : '#1c1e21';
  const mutedColor = isDark ? '#b0b3b8' : '#65676b';

  if (isLoadingGroup && !group) {
    return (
      <View className="flex-1 bg-white dark:bg-[#18191a]">
        <View
          style={{ height: Platform.OS === 'web' ? undefined : 176 }}
          className="relative w-full h-44 sm:h-52 bg-emerald-700 dark:bg-emerald-900 overflow-hidden"
        >
          <Pressable
            onPress={handleBack}
            hitSlop={8}
            className="absolute top-3 left-3 z-30 h-9 w-9 rounded-full bg-black/35 items-center justify-center active:scale-95"
          >
            <AppIcon
              android="arrow_back"
              ios="arrow.left"
              size={20}
              color="#ffffff"
            />
          </Pressable>
        </View>
        <View className="w-full max-w-[720px] mx-auto px-4 pt-4 gap-4">
          <View className="flex-row items-center gap-3 -mt-10">
            <Skeleton className="h-[68px] w-[68px] rounded-2xl" />
            <View className="flex-1 gap-2 pt-6">
              <Skeleton className="h-5 w-48 rounded-md" />
              <Skeleton className="h-3.5 w-32 rounded-md" />
            </View>
          </View>
          <Skeleton className="h-24 w-full rounded-xl" />
        </View>
      </View>
    );
  }

  if (notFound && !group) {
    return (
      <View className="flex-1 bg-white dark:bg-[#18191a]">
        <View className="relative h-14 px-3 flex-row items-center gap-3 border-b border-[#f0f2f5] dark:border-[#2d2e2f] bg-white dark:bg-[#242526]">
          <Pressable
            onPress={handleBack}
            hitSlop={10}
            className="h-9 w-9 items-center justify-center rounded-full active:bg-[#f0f2f5] dark:active:bg-[#3a3b3c]"
          >
            <AppIcon
              android="arrow_back"
              ios="arrow.left"
              size={22}
              color={iconColor}
            />
          </Pressable>
          <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb]">
            {locale === 'bn' ? 'গ্রুপ' : 'Group'}
          </Text>
        </View>
        <View className="flex-1 items-center justify-center p-6">
          <EmptyState
            iconAndroid="groups"
            title={locale === 'bn' ? 'গ্রুপ পাওয়া যায়নি' : 'Group Not Found'}
            description={
              locale === 'bn'
                ? 'এই গ্রুপটি আর উপলব্ধ নেই অথবা সরিয়ে ফেলা হয়েছে।'
                : 'This group could not be found or is no longer available.'
            }
            actionLabel={locale === 'bn' ? 'ফিরে যান' : 'Go Back'}
            onAction={handleBack}
          />
        </View>
      </View>
    );
  }

  if (!group) {
    return null;
  }

  const avatarUri = normalizeMediaUrl(group.avatarUrl);
  const coverUri = normalizeMediaUrl(group.coverUrl);
  const isPrivate = group.visibility === 'PRIVATE';
  const showLockedNotice = isPrivate && hasViewerMembership && !isMember;
  const uploadAccentColor = isGroupUploadSuccess
    ? '#059669'
    : postUploadType === 'BLOOD'
      ? '#e11d48'
      : '#0866FF';

  return (
    <View className="flex-1 bg-white dark:bg-[#18191a]">
      <ScrollView
        className="flex-1 bg-white dark:bg-[#18191a]"
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={isDark ? '#ffffff' : '#059669'}
          />
        }
      >
        <View className="w-full max-w-[720px] mx-auto">
          {/* 1. Group Cover Banner & Header Card */}
          <View className="w-full bg-white dark:bg-[#242526] border-b border-[#e4e6eb]/70 dark:border-[#393a3b]/70 pb-4">
            {/* Cover Photo Banner with Back & 3-dot Menu (matching ProfileView) */}
            <View
              style={{ height: Platform.OS === 'web' ? undefined : 176 }}
              className="relative w-full h-44 sm:h-52 bg-emerald-700 dark:bg-emerald-900 overflow-hidden"
            >
              {coverUri ? (
                <Image
                  source={{ uri: coverUri }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              ) : (
                <View className="flex-1 items-end justify-end p-4 opacity-20">
                  <AppIcon android="groups" size={64} color="#ffffff" />
                </View>
              )}

              {/* Top-Left Back Button */}
              <Pressable
                onPress={handleBack}
                hitSlop={8}
                accessibilityLabel={locale === 'bn' ? 'ফিরে যান' : 'Back'}
                className="absolute top-3 left-3 z-30 h-9 w-9 rounded-full bg-black/35 items-center justify-center active:scale-95"
              >
                <AppIcon
                  android="arrow_back"
                  ios="arrow.left"
                  size={20}
                  color="#ffffff"
                />
              </Pressable>

              {/* Top-Right 3-Dot Menu Button */}
              <Pressable
                onPress={() => openDrawer('menu')}
                hitSlop={8}
                accessibilityLabel={
                  locale === 'bn' ? 'গ্রুপ অপশন' : 'Group Options'
                }
                className="absolute top-3 right-3 z-30 h-9 w-9 rounded-full bg-black/35 items-center justify-center active:scale-95"
              >
                <AppIcon android="more_vert" size={20} color="#ffffff" />
              </Pressable>
            </View>

            {/* Avatar + Name + Action Row */}
            <View className="px-4 -mt-8 flex-row items-end justify-between gap-3 relative z-20">
              <View className="flex-row items-end gap-3 flex-1 min-w-0">
                <View className="h-[68px] w-[68px] shrink-0 rounded-2xl border-4 border-white dark:border-[#242526] bg-teal-600 items-center justify-center overflow-hidden shadow-sm">
                  {avatarUri ? (
                    <Image
                      source={{ uri: avatarUri }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                  ) : (
                    <Text className="text-white font-bold text-2xl">
                      {group.name?.charAt(0)?.toUpperCase() || 'G'}
                    </Text>
                  )}
                </View>

                <View className="flex-1 min-w-0 pt-9">
                  <Text
                    numberOfLines={2}
                    className="text-[19px] font-bold text-[#050505] dark:text-[#e4e6eb] leading-tight"
                  >
                    {group.name}
                  </Text>
                  <View className="flex-row items-center flex-wrap gap-2 mt-0.5">
                    {group.slug ? (
                      <Text
                        numberOfLines={1}
                        className="text-[13px] text-[#65676b] dark:text-[#b0b3b8]"
                      >
                        @{group.slug}
                      </Text>
                    ) : null}
                    <View className="flex-row items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5">
                      <AppIcon
                        android={isPrivate ? 'lock' : 'public'}
                        size={11}
                        color="#059669"
                      />
                      <Text className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {isPrivate
                          ? locale === 'bn'
                            ? 'প্রাইভেট'
                            : 'Private'
                          : locale === 'bn'
                            ? 'পাবলিক'
                            : 'Public'}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {hasViewerMembership && isMember ? (
                <Pressable
                  onPress={handleOpenInvite}
                  style={{
                    backgroundColor: isDark
                      ? 'rgba(8, 102, 255, 0.18)'
                      : '#e7f1ff',
                    borderColor: isDark
                      ? 'rgba(76, 151, 255, 0.35)'
                      : '#c2dcff',
                  }}
                  className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl border shrink-0 active:opacity-85"
                >
                  <AppIcon
                    android="person_add"
                    ios="person.badge.plus"
                    size={16}
                    color={isDark ? '#60a5fa' : '#0866FF'}
                  />
                  <Text
                    style={{ color: isDark ? '#60a5fa' : '#0866FF' }}
                    className="text-[13.5px] font-bold"
                  >
                    {locale === 'bn' ? 'আমন্ত্রণ' : 'Invite'}
                  </Text>
                </Pressable>
              ) : hasViewerMembership && !isMember ? (
                <Pressable
                  onPress={handleToggleMembership}
                  disabled={isActionLoading}
                  style={{
                    borderColor:
                      membershipStatus === 'PENDING' ? '#f59e0b' : '#059669',
                  }}
                  className={`flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl border shrink-0 active:opacity-85 ${
                    membershipStatus === 'PENDING'
                      ? 'bg-amber-50 dark:bg-amber-950/40'
                      : 'bg-emerald-600'
                  }`}
                >
                  {isActionLoading ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text
                      className={`text-[13.5px] font-bold ${
                        membershipStatus === 'PENDING'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-white'
                      }`}
                    >
                      {membershipStatus === 'PENDING'
                        ? locale === 'bn'
                          ? 'পাঠানো হয়েছে'
                          : 'Requested'
                        : locale === 'bn'
                          ? 'যুক্ত হোন'
                          : 'Join'}
                    </Text>
                  )}
                </Pressable>
              ) : null}
            </View>

            {/* Description & Stats */}
            <View className="px-4 mt-3 gap-2.5">
              {group.description ? (
                <Text className="text-[14px] text-[#1c1e21] dark:text-[#e4e6eb] leading-relaxed">
                  {group.description}
                </Text>
              ) : null}

              <View className="flex-row items-center flex-wrap gap-x-4 gap-y-2 pt-2.5 border-t border-[#f0f2f5] dark:border-[#393a3b]">
                {hasViewerMembership && isMember ? (
                  <View className="flex-row items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5">
                    <AppIcon
                      android={
                        membershipStatus === 'OWNER'
                          ? 'verified_user'
                          : 'check_circle'
                      }
                      size={12.5}
                      color="#059669"
                    />
                    <Text className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300">
                      {membershipStatus === 'OWNER'
                        ? locale === 'bn'
                          ? 'অ্যাডমিন'
                          : 'Owner'
                        : locale === 'bn'
                          ? 'যুক্ত আছেন'
                          : 'Joined'}
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  onPress={() => openDrawer('members')}
                  hitSlop={6}
                  className="flex-row items-center gap-1.5 active:opacity-75"
                >
                  <AppIcon android="groups" size={16} color="#059669" />
                  <Text className="text-[13.5px] text-[#65676b] dark:text-[#b0b3b8]">
                    <Text className="font-bold text-[#050505] dark:text-[#e4e6eb]">
                      {group.memberCount ?? 0}
                    </Text>{' '}
                    {locale === 'bn' ? 'জন সদস্য' : 'members'}
                  </Text>
                </Pressable>

                <View className="flex-row items-center gap-1.5">
                  <AppIcon android="article" size={16} color="#0866FF" />
                  <Text className="text-[13.5px] text-[#65676b] dark:text-[#b0b3b8]">
                    <Text className="font-bold text-[#050505] dark:text-[#e4e6eb]">
                      {typeof group.postCount === 'number'
                        ? group.postCount
                        : posts.length}
                    </Text>{' '}
                    {locale === 'bn' ? 'পোস্ট' : 'posts'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Feed-style Soft Separator */}
          <View className="h-2 w-full bg-[#f0f2f5] dark:bg-[#18191a]" />

          {/* 2. Locked Private Group or Full-Width Composer + Feed Posts */}
          {showLockedNotice ? (
            <View className="w-full bg-white dark:bg-[#242526] border-y border-[#e4e6eb] dark:border-[#393a3b] px-6 py-8 items-center gap-2.5">
              <View className="h-14 w-14 rounded-full bg-amber-50 dark:bg-amber-950/40 items-center justify-center">
                <AppIcon android="lock" size={26} color="#d97706" />
              </View>
              <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] text-center">
                {locale === 'bn'
                  ? 'এটি একটি প্রাইভেট গ্রুপ'
                  : 'This is a Private Group'}
              </Text>
              <Text className="text-[13.5px] text-[#65676b] dark:text-[#b0b3b8] text-center">
                {locale === 'bn'
                  ? 'প্রাইভেট গ্রুপ — পোস্ট ও সদস্যদের দেখতে এই গ্রুপে যুক্ত হোন।'
                  : 'Join this group to view its posts and members.'}
              </Text>
            </View>
          ) : (
            <View className="w-full">
              {/* Full-Width Feed-Style Post Composer Card for Group Members */}
              {isMember ? (
                <>
                  <View className="w-full bg-white dark:bg-[#242526] px-3 pt-3 pb-2.5">
                    {/* Top Row: User Avatar + Input Pill */}
                    <View className="flex-row items-center gap-3">
                      <Pressable
                        onPress={() => router.push('/profile')}
                        className="active:opacity-80"
                      >
                        <UserAvatar
                          avatarUrl={
                            currentUser?.avatarUrl || (currentUser as any)?.avatar
                          }
                          name={currentUser?.name || 'User'}
                          frameCode={(currentUser as any)?.activeAvatarFrame}
                          isOnline={isUserOnline(currentUser?.id)}
                          size="md"
                          sizePx={43}
                        />
                      </Pressable>

                      <Pressable
                        disabled={isGroupUploading}
                        onPress={() =>
                          openComposer({
                            mode: 'TEXT',
                            groupContext: {
                              id: group.id,
                              name: group.name,
                              slug: group.slug,
                            },
                          })
                        }
                        className="h-10 flex-1 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] px-4 justify-center active:opacity-80 disabled:opacity-60"
                      >
                        <Text className="text-[14px] font-bold text-[#4b4f56] dark:text-[#d0d2d6]">
                          {(() => {
                            const firstName =
                              currentUser?.name?.trim()?.split(' ')?.[0] || '';
                            return locale === 'bn'
                              ? firstName
                                ? `${firstName}, গ্রুপে কী ভাবছেন?`
                                : 'গ্রুপে কী ভাবছেন?'
                              : firstName
                                ? `${firstName}, write something...`
                                : 'Write something in this group...';
                          })()}
                        </Text>
                      </Pressable>
                    </View>

                    {/* 3-Column Bottom Action Buttons matching Feed HomeScreen */}
                    <View className="flex-row items-center justify-between gap-1 mt-2.5 pt-0.5">
                      {/* 1. Photo/Video */}
                      <Pressable
                        disabled={isGroupUploading}
                        onPress={() =>
                          openComposer({
                            mode: 'TEXT',
                            action: 'photo',
                            groupContext: {
                              id: group.id,
                              name: group.name,
                              slug: group.slug,
                            },
                          })
                        }
                        className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-xl active:opacity-75 disabled:opacity-60"
                      >
                        <AppIcon
                          android="image"
                          ios="photo"
                          size={20}
                          color="#45bd62"
                        />
                        <Text className="text-[12.5px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                          {locale === 'bn' ? 'ছবি / মিডিয়া' : 'Photo/video'}
                        </Text>
                      </Pressable>

                      {/* 2. Dua */}
                      <Pressable
                        disabled={isGroupUploading}
                        onPress={() =>
                          openComposer({
                            mode: 'DUA',
                            groupContext: {
                              id: group.id,
                              name: group.name,
                              slug: group.slug,
                            },
                          })
                        }
                        className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-xl active:opacity-75 disabled:opacity-60"
                      >
                        <AppIcon
                          android="menu_book"
                          ios="book"
                          size={20}
                          color="#0866FF"
                        />
                        <Text className="text-[12.5px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                          {locale === 'bn' ? 'পবিত্র দোয়া' : 'Dua'}
                        </Text>
                      </Pressable>

                      {/* 3. Blood (রক্তদান) */}
                      <Pressable
                        disabled={isGroupUploading}
                        onPress={() =>
                          openComposer({
                            mode: 'BLOOD_REQUEST',
                            groupContext: {
                              id: group.id,
                              name: group.name,
                              slug: group.slug,
                            },
                          })
                        }
                        className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-xl active:opacity-75 disabled:opacity-60"
                      >
                        <AppIcon
                          android="water_drop"
                          ios="drop.fill"
                          size={20}
                          color="#e11d48"
                        />
                        <Text className="text-[12.5px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                          {locale === 'bn' ? 'রক্তদান' : 'Blood'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                  <View className="h-2 w-full bg-[#f0f2f5] dark:bg-[#18191a]" />
                </>
              ) : null}

              {/* Live Group Posting Animation Strip (Matches MobileNav upload colors & checkmark) */}
              {showPostingIndicator ? (
                <>
                  <View className="w-full bg-white dark:bg-[#242526]">
                    <View className="flex-row items-center gap-3 px-3.5 py-2.5">
                      <View
                        style={{ backgroundColor: uploadAccentColor }}
                        className="h-9 w-9 rounded-full items-center justify-center shrink-0 shadow-xs"
                      >
                        {isGroupUploading ? (
                          <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                          <AppIcon
                            android="check"
                            ios="checkmark"
                            size={20}
                            weight="bold"
                            color="#ffffff"
                          />
                        )}
                      </View>
                      <View className="flex-1 min-w-0">
                        <Text
                          className={`text-[14px] font-bold ${
                            isGroupUploadSuccess
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#050505] dark:text-[#e4e6eb]'
                          }`}
                        >
                          {isGroupUploading
                            ? locale === 'bn'
                              ? 'গ্রুপে পোস্ট হচ্ছে...'
                              : 'Posting to group...'
                            : locale === 'bn'
                              ? 'পোস্ট প্রকাশিত হয়েছে!'
                              : 'Post published!'}
                        </Text>
                        <Text className="text-[12px] text-[#65676b] dark:text-[#b0b3b8]">
                          {isGroupUploading
                            ? locale === 'bn'
                              ? 'দয়া করে একটু অপেক্ষা করুন'
                              : 'Just a moment'
                            : locale === 'bn'
                              ? 'আপনার পোস্টটি এখন সবাই দেখতে পাচ্ছেন'
                              : 'Your post is now live in the group'}
                        </Text>
                      </View>
                    </View>
                    <View className="h-[3px] w-full bg-[#e6e9ef] dark:bg-[#3a3b3c] overflow-hidden">
                      <Animated.View
                        style={{
                          height: '100%',
                          backgroundColor: uploadAccentColor,
                          width: isGroupUploadSuccess
                            ? '100%'
                            : uploadProgressAnim.interpolate({
                                inputRange: [0, 0.5, 1],
                                outputRange: ['18%', '68%', '100%'],
                              }),
                          transform: isGroupUploadSuccess
                            ? []
                            : [
                                {
                                  translateX: uploadProgressAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [-80, 260],
                                  }),
                                },
                              ],
                        }}
                      />
                    </View>
                  </View>
                  <View className="h-2 w-full bg-[#f0f2f5] dark:bg-[#18191a]" />
                </>
              ) : null}

              {/* Full-Width Group Posts Feed matching index.tsx */}
              {isPostsLoading ? (
                <View className="w-full">
                  {[0, 1, 2].map((i) => (
                    <View
                      key={i}
                      className={`bg-white dark:bg-[#242526] border-b border-[#d9dde4] dark:border-[#393a3b] p-3 gap-3 ${
                        i > 0 ? 'mt-2 border-t' : ''
                      }`}
                    >
                      <View className="flex-row items-center gap-2.5">
                        <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                        <View className="flex-1 gap-1.5">
                          <Skeleton className="h-3.5 w-32 rounded-md" />
                          <Skeleton className="h-2.5 w-20 rounded-md" />
                        </View>
                      </View>
                      <View className="gap-1.5">
                        <Skeleton className="h-4 w-5/6 rounded-md" />
                        <Skeleton className="h-4 w-full rounded-md" />
                        <Skeleton className="h-4 w-3/4 rounded-md" />
                      </View>
                    </View>
                  ))}
                </View>
              ) : posts.length === 0 ? (
                <View className="w-full bg-white dark:bg-[#242526] border-b border-[#e4e6eb] dark:border-[#393a3b] py-4">
                  <EmptyState
                    iconAndroid="article"
                    title={
                      locale === 'bn' ? 'এখনো কোনো পোস্ট নেই' : 'No Posts Yet'
                    }
                    description={
                      isMember
                        ? locale === 'bn'
                          ? 'প্রথম পোস্টটি আপনিই শেয়ার করুন।'
                          : 'Be the first to share a post in this group.'
                        : locale === 'bn'
                          ? 'এই গ্রুপে এখনো কোনো পোস্ট করা হয়নি।'
                          : 'No posts have been shared in this group yet.'
                    }
                  />
                </View>
              ) : (
                <View className="w-full bg-white dark:bg-[#242526] overflow-hidden">
                  {posts.map((post, index) => (
                    <React.Fragment key={post.id}>
                      {index > 0 && (
                        <View className="h-2 w-full bg-[#f0f2f5] dark:bg-[#18191a]" />
                      )}
                      <View
                        nativeID={`group-post-${post.id}`}
                        collapsable={false}
                      >
                        <FeedPostCard post={post} defaultShowArabic={true} />
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* 3-Dot Right Sliding Drawer (Group Options & Members List) */}
      {isDrawerOpen ? (
        <RootOverlayPortal>
          <View style={StyleSheet.absoluteFill}>
            <Animated.View
              style={{
                flex: 1,
                flexDirection: 'row',
                justifyContent: 'flex-end',
                backgroundColor: backdropAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)'],
                }),
              }}
            >
              {/* Backdrop tap area */}
              <Pressable
                className="flex-1"
                onPress={() => closeDrawer()}
                accessibilityLabel={
                  locale === 'bn' ? 'ড্রয়ার বন্ধ করুন' : 'Close drawer'
                }
              />

              {/* Right Drawer Panel */}
              <Animated.View
                style={[
                  {
                    transform: [{ translateX: slideAnim }],
                    backgroundColor: isDark ? '#242526' : '#ffffff',
                    height: '100%',
                    paddingTop: topInsetPadding,
                    paddingBottom: bottomInsetPadding,
                  },
                ]}
                className="w-[86%] sm:w-[380px] max-w-[92%] border-l border-[#e4e6eb] dark:border-[#393a3b] shadow-2xl flex-col select-none overflow-hidden"
              >
                {drawerSection === 'menu' ? (
                  <>
                    {/* Drawer Menu Header */}
                    <View className="flex-row items-center justify-between px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#393a3b]">
                      <View className="flex-row items-center gap-2">
                        <AppIcon
                          android="more_vert"
                          size={20}
                          color={isDark ? '#e4e6eb' : '#050505'}
                        />
                        <Text className="text-[17.5px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                          {locale === 'bn' ? 'গ্রুপ অপশন' : 'Group Options'}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => closeDrawer()}
                        hitSlop={6}
                        accessibilityLabel={
                          locale === 'bn' ? 'বন্ধ করুন' : 'Close'
                        }
                        className="h-9 w-9 items-center justify-center rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] active:bg-[#e4e6eb] dark:active:bg-[#4e4f50]"
                      >
                        <AppIcon
                          android="close"
                          size={20}
                          color={isDark ? '#e4e6eb' : '#050505'}
                        />
                      </Pressable>
                    </View>

                    {/* Menu Items */}
                    <ScrollView
                      className="flex-1 p-4"
                      contentContainerClassName="pb-5"
                      showsVerticalScrollIndicator={false}
                    >
                      <Text className="px-2 pb-2 text-[12.5px] font-bold text-[#65676b] dark:text-[#b0b3b8] uppercase tracking-wider">
                        {locale === 'bn' ? 'গ্রুপ মেনু' : 'Group Menu'}
                      </Text>

                      <View className="gap-1.5">
                        {/* 1. Members Option */}
                        <Pressable
                          onPress={() => setDrawerSection('members')}
                          className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                        >
                          <View className="flex-row items-center gap-3.5 flex-1">
                            <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-emerald-600">
                              <AppIcon
                                android="groups"
                                size={19}
                                weight="bold"
                                color="#ffffff"
                              />
                            </View>
                            <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                              {locale === 'bn' ? 'সদস্যবৃন্দ' : 'Members'}
                            </Text>
                            <View className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 mr-1">
                              <Text className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300">
                                {group.memberCount ?? members.length}
                              </Text>
                            </View>
                            <AppIcon
                              android="chevron_right"
                              size={18}
                              color={mutedColor}
                            />
                          </View>
                        </Pressable>

                        {/* 2. Invite Friends Option */}
                        {(!isPrivate || isMember) && (
                          <Pressable
                            onPress={() => {
                              closeDrawer(() => {
                                handleOpenInvite();
                              });
                            }}
                            className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                          >
                            <View className="flex-row items-center gap-3.5 flex-1">
                              <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-[#0866FF]">
                                <AppIcon
                                  android="person_add"
                                  ios="person.badge.plus"
                                  size={18}
                                  weight="bold"
                                  color="#ffffff"
                                />
                              </View>
                              <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                                {locale === 'bn'
                                  ? 'বন্ধুদের আমন্ত্রণ জানান'
                                  : 'Invite Friends'}
                              </Text>
                            </View>
                          </Pressable>
                        )}

                        {/* 3. Share Group Option */}
                        <Pressable
                          onPress={() => {
                            closeDrawer(() => {
                              handleShareGroup();
                            });
                          }}
                          className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                        >
                          <View className="flex-row items-center gap-3.5 flex-1">
                            <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-sky-500">
                              <AppIcon
                                android="share"
                                size={19}
                                weight="bold"
                                color="#ffffff"
                              />
                            </View>
                            <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                              {locale === 'bn'
                                ? 'গ্রুপ শেয়ার করুন'
                                : 'Share Group'}
                            </Text>
                          </View>
                        </Pressable>

                        {/* 3. Leave Group Option (for non-owner members) */}
                        {isMember && membershipStatus !== 'OWNER' ? (
                          <Pressable
                            onPress={() => {
                              closeDrawer(() => {
                                handleToggleMembership();
                              });
                            }}
                            className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                          >
                            <View className="flex-row items-center gap-3.5 flex-1">
                              <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-rose-600">
                                <AppIcon
                                  android="logout"
                                  size={19}
                                  weight="bold"
                                  color="#ffffff"
                                />
                              </View>
                              <Text className="text-[15px] font-semibold text-rose-600 dark:text-rose-400 leading-snug flex-1">
                                {locale === 'bn'
                                  ? 'গ্রুপ থেকে বের হোন'
                                  : 'Leave Group'}
                              </Text>
                            </View>
                          </Pressable>
                        ) : null}
                      </View>
                    </ScrollView>
                  </>
                ) : (
                  <>
                    {/* Drawer Members Sub-View Header */}
                    <View className="flex-row items-center justify-between px-3 py-3.5 border-b border-[#e4e6eb] dark:border-[#393a3b]">
                      <View className="flex-row items-center gap-2 flex-1 min-w-0">
                        <Pressable
                          onPress={() => setDrawerSection('menu')}
                          hitSlop={6}
                          accessibilityLabel={
                            locale === 'bn' ? 'মেনুতে ফিরুন' : 'Back to menu'
                          }
                          className="h-9 w-9 items-center justify-center rounded-full active:bg-[#f0f2f5] dark:active:bg-[#3a3b3c]"
                        >
                          <AppIcon
                            android="arrow_back"
                            ios="arrow.left"
                            size={20}
                            color={isDark ? '#e4e6eb' : '#050505'}
                          />
                        </Pressable>
                        <Text
                          numberOfLines={1}
                          className="text-[17.5px] font-bold text-[#050505] dark:text-[#e4e6eb] flex-1"
                        >
                          {locale === 'bn' ? 'সদস্যবৃন্দ' : 'Members'} (
                          {group.memberCount ?? members.length})
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => closeDrawer()}
                        hitSlop={6}
                        accessibilityLabel={
                          locale === 'bn' ? 'বন্ধ করুন' : 'Close'
                        }
                        className="h-9 w-9 items-center justify-center rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] active:bg-[#e4e6eb] dark:active:bg-[#4e4f50]"
                      >
                        <AppIcon
                          android="close"
                          size={20}
                          color={isDark ? '#e4e6eb' : '#050505'}
                        />
                      </Pressable>
                    </View>

                    {/* Members Scrollable List */}
                    <ScrollView
                      className="flex-1 px-4"
                      contentContainerClassName="pb-6"
                      showsVerticalScrollIndicator={false}
                    >
                      {showLockedNotice ? (
                        <View className="py-10 items-center gap-2.5">
                          <AppIcon android="lock" size={28} color="#d97706" />
                          <Text className="text-[14px] text-[#65676b] dark:text-[#b0b3b8] text-center">
                            {locale === 'bn'
                              ? 'প্রাইভেট গ্রুপ — সদস্যদের দেখতে এই গ্রুপে যুক্ত হোন।'
                              : 'Private group — join to view members.'}
                          </Text>
                        </View>
                      ) : isMembersLoading ? (
                        <View className="py-4 gap-3.5">
                          {[0, 1, 2, 3].map((i) => (
                            <View
                              key={i}
                              className="flex-row items-center gap-3 py-1"
                            >
                              <Skeleton className="h-12 w-12 rounded-full" />
                              <View className="flex-1 gap-1.5">
                                <Skeleton className="h-4 w-36 rounded-md" />
                                <Skeleton className="h-3 w-24 rounded-md" />
                              </View>
                            </View>
                          ))}
                        </View>
                      ) : members.length === 0 ? (
                        <EmptyState
                          iconAndroid="groups"
                          title={
                            locale === 'bn'
                              ? 'কোনো সদস্য পাওয়া যায়নি'
                              : 'No Members'
                          }
                        />
                      ) : (
                        <View className="divide-y divide-[#e4e6eb] dark:divide-[#393a3b]">
                          {members.map((m) => (
                            <Pressable
                              key={m.id}
                              onPress={() =>
                                closeDrawer(() =>
                                  router.push(
                                    (currentUser?.id === m.user.id
                                      ? '/profile'
                                      : `/${m.user.username}`) as any
                                  )
                                )
                              }
                              className="py-3.5 flex-row items-center justify-between gap-3 active:opacity-80"
                            >
                              <View className="flex-row items-center gap-3.5 flex-1 min-w-0">
                                <UserAvatar
                                  avatarUrl={m.user.avatarUrl}
                                  name={m.user.name}
                                  size="lg"
                                  sizePx={46}
                                />
                                <View className="flex-1 min-w-0">
                                  <Text
                                    numberOfLines={1}
                                    className="text-base font-bold text-[#050505] dark:text-[#e4e6eb]"
                                  >
                                    {m.user.name}
                                  </Text>
                                  <Text
                                    numberOfLines={1}
                                    className="text-[14px] text-[#65676b] dark:text-[#b0b3b8] mt-0.5"
                                  >
                                    @{m.user.username}
                                  </Text>
                                </View>
                              </View>

                              {m.role !== 'MEMBER' ? (
                                <View className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 shrink-0">
                                  <Text className="text-[11.5px] font-bold text-emerald-700 dark:text-emerald-300">
                                    {m.role}
                                  </Text>
                                </View>
                              ) : null}
                            </Pressable>
                          ))}
                        </View>
                      )}
                    </ScrollView>
                  </>
                )}
              </Animated.View>
            </Animated.View>
          </View>
        </RootOverlayPortal>
      ) : null}

      <GroupInviteModal
        visible={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        group={group}
        members={members}
      />
    </View>
  );
}
