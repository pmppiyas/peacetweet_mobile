import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Share,
  Modal,
  Platform,
  Animated,
  StatusBar,
  StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useFeed } from '@/providers/FeedProvider';
import {
  feedApi,
  mergeUpdatedFeedItem,
  subscribeToPostDeleted,
  subscribeToPostUpdated,
  subscribeToPostStatsUpdated,
} from '@/features/feed/api/feed.api';

const DEFAULT_PROFILE_COVER = require('@/assets/images/post-bg-warm-vintage.jpg');
import { AppIcon } from '@/components/ui/Icon';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { NoorThemeAura } from '@/components/ui/NoorThemeAura';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ProfileCustomizeModal } from './ProfileCustomizeModal';
import { FeedPostCard } from '@/features/feed/components/FeedPostCard';
import { FeedItem } from '@/features/feed/types/feed.types';
import { FriendItem } from '@/features/friends/types/friends.types';
import { GroupItem } from '@/features/groups/types/groups.types';
import { SavedFeedItem } from '@/types/saved.types';
import { profileApi } from '../api/profile.api';
import { friendsApi } from '@/features/friends/api/friends.api';
import { bookmarkApi } from '@/features/bookmark/api/bookmark.api';
import {
  UserProfileResponse,
  ProfileTab,
  FriendshipStatus,
} from '../types/profile.types';
import { User, BloodGroup, UserBadge } from '@/types/user.types';
import { Skeleton } from '@/components/ui/Skeleton';
import { PostCardSkeleton } from './ProfileSkeleton';
import { PhotoEditorModal, PhotoEditorMode } from './PhotoEditorModal';
import * as ImagePicker from 'expo-image-picker';
import {
  uploadsApi,
  normalizeMediaUrl,
} from '@/features/uploads/api/uploads.api';
import { queryCache } from '@/lib/cache/queryCache';

export function formatProfileDate(
  dateStr?: string | null,
  locale: 'bn' | 'en' = 'en'
): string {
  if (!dateStr) return locale === 'bn' ? 'আজ' : 'Today';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const monthsEn = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const monthsBn = [
      'জানুয়ারি',
      'ফেব্রুয়ারি',
      'মার্চ',
      'এপ্রিল',
      'মে',
      'জুন',
      'জুলাই',
      'আগস্ট',
      'সেপ্টেম্বর',
      'অক্টোবর',
      'নভেম্বর',
      'ডিসেম্বর',
    ];
    const m = locale === 'bn' ? monthsBn[d.getMonth()] : monthsEn[d.getMonth()];
    const day = d.getDate();
    const year = d.getFullYear();
    return `${m} ${day}, ${year}`;
  } catch {
    return dateStr;
  }
}

const formatBloodGroup = (bg?: BloodGroup | string | null): string | null => {
  if (!bg) return null;
  const map: Record<string, string> = {
    A_POSITIVE: 'A+',
    A_NEGATIVE: 'A-',
    B_POSITIVE: 'B+',
    B_NEGATIVE: 'B-',
    AB_POSITIVE: 'AB+',
    AB_NEGATIVE: 'AB-',
    O_POSITIVE: 'O+',
    O_NEGATIVE: 'O-',
  };
  return map[bg] || bg;
};

export interface ProfileViewProps {
  targetUser?: UserProfileResponse | User | null;
  initialTab?: ProfileTab;
  onRefreshProfile?: () => Promise<void>;
  showBackButton?: boolean;
}

export function ProfileView({
  targetUser,
  initialTab = 'overview',
  onRefreshProfile,
  showBackButton = false,
}: ProfileViewProps) {
  const { locale, theme, isUserOnline } = useUi();
  const insets = useSafeAreaInsets();
  const appTopStart = Math.max(
    insets.top || 0,
    Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0
  );
  const systemBottomBarHeight =
    insets.bottom > 0 ? insets.bottom : Platform.OS === 'android' ? 20 : 0;
  const { user: authUser, isAuthenticated, setUser } = useAuth();
  const { items: feedItems, refreshFeed } = useFeed();

  const isOwner = Boolean(
    !targetUser ||
    (authUser &&
      targetUser &&
      (authUser.id === targetUser.id ||
        authUser.username?.toLowerCase() ===
          targetUser.username?.toLowerCase()))
  );

  const displayUser = isOwner ? authUser || targetUser : targetUser || authUser;

  // Tabs
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);

  // Bio state
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioInput, setBioInput] = useState(displayUser?.bio || '');
  const [isSavingBio, setIsSavingBio] = useState(false);

  // Friendship action state
  const initialFriendship = (displayUser as UserProfileResponse)?.friendship;
  const [friendshipStatus, setFriendshipStatus] = useState<FriendshipStatus>(
    initialFriendship?.status || 'NONE'
  );
  const [requestId, setRequestId] = useState<string | null>(
    initialFriendship?.requestId || null
  );
  const [isFriendActionLoading, setIsFriendActionLoading] = useState(false);
  const [unfriendConfirmVisible, setUnfriendConfirmVisible] = useState(false);

  // Data states
  const [posts, setPosts] = useState<FeedItem[]>([]);
  const [isPostsLoading, setIsPostsLoading] = useState(false);

  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [totalFriends, setTotalFriends] = useState(0);
  const [isFriendsLoading, setIsFriendsLoading] = useState(false);

  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [isGroupsLoading, setIsGroupsLoading] = useState(false);

  const [savedItems, setSavedItems] = useState<SavedFeedItem[]>([]);
  const [isSavedLoading, setIsSavedLoading] = useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Direct Cover & Avatar Photo Editor states
  const [photoEditorMode, setPhotoEditorMode] =
    useState<PhotoEditorMode>('cover');
  const [photoEditorSrc, setPhotoEditorSrc] = useState<string | null>(null);
  const [isPhotoEditorOpen, setIsPhotoEditorOpen] = useState(false);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [isManagementDrawerOpen, setIsManagementDrawerOpen] = useState(false);
  const [isCustomizeModalOpen, setIsCustomizeModalOpen] = useState(false);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [coverLoadFailed, setCoverLoadFailed] = useState(false);

  const slideAnim = useRef(new Animated.Value(380)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  // External pinned tab switcher tracking (eliminates Android stickyHeaderIndices jitter)
  const scrollY = useRef(new Animated.Value(0)).current;
  const [tabsBarOffsetY, setTabsBarOffsetY] = useState(0);
  const [scrollViewportHeight, setScrollViewportHeight] = useState(0);
  const [isTabsPinned, setIsTabsPinned] = useState(false);
  const isTabsPinnedRef = useRef(false);

  useEffect(() => {
    if (isManagementDrawerOpen) {
      slideAnim.setValue(380);
      backdropAnim.setValue(0);
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          damping: 25,
          stiffness: 220,
          mass: 0.8,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();
    }
  }, [isManagementDrawerOpen, slideAnim, backdropAnim]);

  const closeManagementDrawer = useCallback(() => {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 380,
        duration: 180,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(() => {
      setIsManagementDrawerOpen(false);
    });
  }, [slideAnim, backdropAnim]);

  // Sync bio input if user changes
  useEffect(() => {
    setBioInput(displayUser?.bio || '');
  }, [displayUser?.bio]);

  // Sync friendship status if targetUser changes
  useEffect(() => {
    const fs = (displayUser as UserProfileResponse)?.friendship;
    if (fs) {
      setFriendshipStatus(fs.status || 'NONE');
      setRequestId(fs.requestId || null);
    }
  }, [displayUser]);

  // Fetch posts for user
  const fetchPosts = useCallback(async () => {
    if (!displayUser?.id) return;
    setIsPostsLoading(true);
    try {
      const items = await profileApi.getUserPosts(displayUser.id);
      items.forEach((p) => {
        if (p?.id) {
          queryCache.set(`post:detail:${p.id}`, p);
        }
      });
      setPosts(items);
    } catch {
      // ignore
    } finally {
      setIsPostsLoading(false);
    }
  }, [displayUser?.id]);

  // Fetch friends for user
  const fetchFriends = useCallback(async () => {
    if (!displayUser?.id) return;
    setIsFriendsLoading(true);
    try {
      const { items, total } = await profileApi.getUserFriends(
        isOwner ? undefined : displayUser.id
      );
      setFriends(items);
      setTotalFriends(total || items.length);
    } catch {
      // ignore
    } finally {
      setIsFriendsLoading(false);
    }
  }, [displayUser?.id, isOwner]);

  // Fetch groups
  const fetchGroups = useCallback(async () => {
    if (!displayUser?.id) return;
    setIsGroupsLoading(true);
    try {
      const items = await profileApi.getUserGroups(
        isOwner ? undefined : displayUser.id
      );
      setGroups(items);
    } catch {
      // ignore
    } finally {
      setIsGroupsLoading(false);
    }
  }, [displayUser?.id, isOwner]);

  // Fetch saved items (only for owner)
  const fetchSaved = useCallback(async () => {
    if (!isOwner || !isAuthenticated) return;
    setIsSavedLoading(true);
    try {
      const res = await bookmarkApi.getSavedItems();
      const items = (res as any)?.data || (Array.isArray(res) ? res : []);
      setSavedItems(items);
    } catch {
      // ignore
    } finally {
      setIsSavedLoading(false);
    }
  }, [isOwner, isAuthenticated]);

  // Initial load
  useEffect(() => {
    fetchPosts();
    fetchFriends();
    fetchGroups();
    if (isOwner && isAuthenticated) {
      fetchSaved();
    }
  }, [
    fetchPosts,
    fetchFriends,
    fetchGroups,
    fetchSaved,
    isOwner,
    isAuthenticated,
  ]);

  useEffect(() => {
    const unsubDelete = subscribeToPostDeleted((postId) => {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setSavedItems((prev) => prev.filter((item) => item.id !== postId));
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

  // Pull to refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (onRefreshProfile) {
        await onRefreshProfile();
      }
      await Promise.all([
        fetchPosts(),
        fetchFriends(),
        fetchGroups(),
        isOwner ? fetchSaved() : Promise.resolve(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Bio save
  const handleSaveBio = async () => {
    if (isSavingBio) return;
    setIsSavingBio(true);
    try {
      const updatedUser = await profileApi.updateProfile({
        bio: bioInput.trim() || null,
      });
      if (updatedUser) {
        setUser(updatedUser);
      }
      setIsEditingBio(false);
    } catch (err) {
      // ignore
    } finally {
      setIsSavingBio(false);
    }
  };

  const handleCancelBio = () => {
    setBioInput(displayUser?.bio || '');
    setIsEditingBio(false);
  };

  // Friend actions
  const handleAddFriend = async () => {
    if (!displayUser?.id || isFriendActionLoading) return;
    setIsFriendActionLoading(true);
    try {
      const res = await friendsApi.sendFriendRequest(displayUser.id);
      setFriendshipStatus('PENDING_SENT');
      if (res?.data?.id) {
        setRequestId(res.data.id);
      }
    } catch {
      // ignore
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!requestId || isFriendActionLoading) return;
    setIsFriendActionLoading(true);
    try {
      await friendsApi.cancelFriendRequest(requestId);
      setFriendshipStatus('NONE');
      setRequestId(null);
    } catch {
      // ignore
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!requestId || isFriendActionLoading) return;
    setIsFriendActionLoading(true);
    try {
      await friendsApi.acceptFriendRequest(requestId);
      setFriendshipStatus('FRIENDS');
    } catch {
      // ignore
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleRejectRequest = async () => {
    if (!requestId || isFriendActionLoading) return;
    setIsFriendActionLoading(true);
    try {
      await friendsApi.rejectFriendRequest(requestId);
      setFriendshipStatus('NONE');
      setRequestId(null);
    } catch {
      // ignore
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleConfirmUnfriend = async () => {
    if (!displayUser?.id || isFriendActionLoading) return;
    setIsFriendActionLoading(true);
    setUnfriendConfirmVisible(false);
    try {
      await friendsApi.unfriend(displayUser.id);
      setFriendshipStatus('NONE');
      setRequestId(null);
    } catch {
      // ignore
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  // Direct Message click -> opens messenger chat
  const handleMessagePress = () => {
    if (!displayUser?.id) return;
    router.push({
      pathname: '/messages',
      params: { userId: displayUser.id },
    });
  };

  // Share profile
  const handleShareProfile = async () => {
    if (!displayUser?.username) return;
    const url = `https://peacetweet.com/${displayUser.username}`;
    try {
      if (
        typeof navigator !== 'undefined' &&
        (navigator as any).clipboard?.writeText
      ) {
        await (navigator as any).clipboard.writeText(url);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        await Share.share({
          message: `${displayUser.name} (@${displayUser.username}) on PeaceTweet: ${url}`,
          url,
        });
      }
    } catch {
      // ignore
    }
  };

  // Trigger file picker directly on the profile page
  // On Web: Opens file input then PhotoEditorModal so position & size can be adjusted during upload
  // On Mobile: Opens native ImagePicker with crop/reposition option, then uploads & saves
  const triggerPhotoPicker = async (mode: PhotoEditorMode) => {
    setPhotoEditorMode(mode);

    if (Platform.OS !== 'web') {
      try {
        let hasPermission = true;
        try {
          const permStatus =
            await ImagePicker.getMediaLibraryPermissionsAsync();
          if (!permStatus.granted && permStatus.canAskAgain) {
            const reqStatus =
              await ImagePicker.requestMediaLibraryPermissionsAsync();
            hasPermission = reqStatus.granted;
          } else if (permStatus.granted) {
            hasPermission = true;
          } else {
            hasPermission = Platform.OS === 'android';
          }
        } catch {
          hasPermission = Platform.OS === 'android';
        }

        let result: ImagePicker.ImagePickerResult;
        try {
          result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: mode === 'avatar' ? [1, 1] : [16, 9],
            quality: 0.85,
          });
        } catch {
          result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: false,
            quality: 0.85,
          });
        }

        if (result.canceled || !result.assets?.length) return;

        const asset = result.assets[0];
        let mimeType = (asset.mimeType || '').toLowerCase().trim();
        let ext = 'jpg';

        if (mimeType.startsWith('image/')) {
          const subtype = mimeType.replace('image/', '').split(';')[0].trim();
          ext = subtype === 'jpeg' ? 'jpg' : subtype;
        } else if (asset.uri) {
          const cleanUri = asset.uri.split('?')[0];
          const uriExt = cleanUri.split('.').pop()?.toLowerCase();
          if (
            uriExt &&
            [
              'png',
              'jpg',
              'jpeg',
              'webp',
              'gif',
              'svg',
              'heic',
              'heif',
              'avif',
              'bmp',
            ].includes(uriExt)
          ) {
            ext = uriExt === 'jpeg' ? 'jpg' : uriExt;
          }
        }

        if (!mimeType || !mimeType.startsWith('image/')) {
          if (ext === 'png') mimeType = 'image/png';
          else if (ext === 'webp') mimeType = 'image/webp';
          else if (ext === 'gif') mimeType = 'image/gif';
          else mimeType = 'image/jpeg';
        }

        const filename =
          asset.fileName ||
          `${mode}_${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`;
        const fileObj = {
          uri: asset.uri,
          name: filename,
          type: mimeType,
        };

        setIsSavingPhoto(true);
        try {
          const res = await uploadsApi.uploadImage(fileObj, filename);
          if (res?.url) {
            const updatePayload =
              mode === 'avatar'
                ? { avatarUrl: res.url }
                : { coverUrl: res.url };
            const updatedUser = await profileApi.updateProfile(updatePayload);
            const mergedUser = {
              ...(authUser || displayUser),
              ...(updatedUser || {}),
              ...updatePayload,
            } as User;
            setUser(mergedUser);
            await Promise.all([
              fetchPosts(),
              refreshFeed(),
              onRefreshProfile ? onRefreshProfile() : Promise.resolve(),
            ]);
          }
        } catch (uploadErr) {
          console.warn('[ProfileView] Upload failed:', uploadErr);
        } finally {
          setIsSavingPhoto(false);
        }
      } catch (err) {
        console.warn('[ProfileView] Photo picker error:', err);
      }
      return;
    }

    if (typeof document === 'undefined') return;

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';

    input.onchange = (e: any) => {
      const file = e.target?.files?.[0];
      if (!file) return;
      const previewUrl = URL.createObjectURL(file);
      setPhotoEditorMode(mode);
      setPhotoEditorSrc(previewUrl);
      setIsPhotoEditorOpen(true);
    };

    document.body.appendChild(input);
    input.click();
    setTimeout(() => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    }, 1000);
  };

  // Save cropped/repositioned photo to server, auto-create post, and update profile immediately
  const handleSaveEditedPhoto = async (
    croppedFile: File | Blob,
    filename: string
  ) => {
    if (isSavingPhoto) return;
    setIsSavingPhoto(true);
    try {
      const uploaded = await uploadsApi.uploadImage(croppedFile, filename);
      if (uploaded?.url) {
        const updatePayload =
          photoEditorMode === 'avatar'
            ? { avatarUrl: uploaded.url }
            : { coverUrl: uploaded.url };
        const updatedUser = await profileApi.updateProfile(updatePayload);
        const mergedUser = {
          ...(authUser || displayUser),
          ...(updatedUser || {}),
          ...updatePayload,
        } as User;
        setUser(mergedUser);
        await Promise.all([
          fetchPosts(),
          refreshFeed(),
          onRefreshProfile ? onRefreshProfile() : Promise.resolve(),
        ]);
      }
      setIsPhotoEditorOpen(false);
    } catch (err) {
      console.warn('Failed to save edited photo:', err);
    } finally {
      setIsSavingPhoto(false);
    }
  };

  const handleOpenPhotoPost = (mode: PhotoEditorMode) => {
    if (!displayUser) return;

    const rawUrl =
      mode === 'avatar' ? displayUser.avatarUrl : displayUser.coverUrl;
    const normalizedTarget = normalizeMediaUrl(rawUrl);
    if (!normalizedTarget || !rawUrl) return;

    const targetFilename =
      normalizedTarget.split('/').pop() || normalizedTarget;

    // 1. Check if a post with this photo already exists in user's posts or global feedItems
    const allKnownPosts = [...posts, ...feedItems];
    const existingPost = allKnownPosts.find(
      (p) =>
        Array.isArray(p.mediaUrls) &&
        p.mediaUrls.some((u) => {
          const norm = normalizeMediaUrl(u);
          return (
            norm === normalizedTarget ||
            (targetFilename.length > 6 && norm.endsWith(targetFilename))
          );
        })
    );

    if (existingPost) {
      // Pre-populate queryCache so /post/[id] renders in 0ms without any loading spinner
      queryCache.set(`post:detail:${existingPost.id}`, existingPost);
      router.push(`/post/${existingPost.id}` as any);
      return;
    }

    // 2. Construct instant post in memory and navigate IMMEDIATELY (0ms delay)
    const caption =
      mode === 'avatar' ? 'Updated profile picture' : 'Updated cover photo';
    const instantId = `photo-${mode}-${displayUser.id}`;

    const instantPost: FeedItem = {
      id: instantId,
      type: 'TEXT',
      content: caption,
      mediaUrls: [normalizedTarget],
      mediaLayout: 'COLLAGE',
      createdAt:
        displayUser.updatedAt ||
        displayUser.createdAt ||
        new Date().toISOString(),
      visibility: 'PUBLIC',
      status: 'PUBLISHED',
      author: {
        id: displayUser.id,
        name: displayUser.name,
        username: displayUser.username,
        avatar: normalizeMediaUrl(displayUser.avatarUrl) || null,
      },
      dua: null,
      stats: {
        reactionCount: 0,
        commentCount: 0,
        saveCount: 0,
        shareCount: 0,
      },
      viewer: {
        hasReacted: false,
        hasSaved: false,
      },
    };

    queryCache.set(`post:detail:${instantId}`, instantPost);
    router.push(`/post/${instantId}` as any);

    // Persist in background (non-blocking) if owner is logged in
    if (isOwner && isAuthenticated) {
      feedApi
        .createPost({
          type: 'TEXT',
          content: caption,
          mediaUrls: [rawUrl],
          mediaLayout: 'COLLAGE',
          visibility: 'PUBLIC',
        })
        .then((res) => {
          const created = ((res as any)?.data ?? res) as FeedItem;
          if (created && created.id) {
            queryCache.set(`post:detail:${instantId}`, created);
            queryCache.set(`post:detail:${created.id}`, created);
            setPosts((prev) => [created, ...prev]);
            refreshFeed();
          }
        })
        .catch(() => {});
    }
  };

  if (!displayUser) {
    return (
      <View className="flex-1 items-center justify-center p-8 bg-white dark:bg-[#18191a]">
        <AppIcon android="person" size={40} color="#65676b" />
        <Text className="text-sm font-bold text-[#65676b] dark:text-[#b0b3b8] mt-3">
          {locale === 'bn' ? 'ব্যবহারকারী পাওয়া যায়নি' : 'User not found'}
        </Text>
      </View>
    );
  }

  const bloodGroupLabel = formatBloodGroup(displayUser.bloodGroup);
  const resolvedCoverUrl = normalizeMediaUrl(displayUser.coverUrl).trim();
  const hasCustomCoverUrl = Boolean(
    resolvedCoverUrl &&
    resolvedCoverUrl !== 'null' &&
    resolvedCoverUrl !== 'undefined'
  );
  const showCustomCover = hasCustomCoverUrl && !coverLoadFailed;
  const resolvedAvatarUrl = normalizeMediaUrl(displayUser.avatarUrl);
  const isDark = theme === 'dark';

  useEffect(() => {
    setCoverLoaded(false);
    setCoverLoadFailed(false);
  }, [resolvedCoverUrl]);

  const profileTabs: { key: ProfileTab; label: string }[] = [
    { key: 'overview', label: locale === 'bn' ? 'এক নজরে' : 'Overview' },
    { key: 'posts', label: locale === 'bn' ? 'পোস্ট' : 'Posts' },
    {
      key: 'friends',
      label:
        locale === 'bn'
          ? `বন্ধু ${totalFriends > 0 ? `(${totalFriends})` : ''}`
          : `Friends ${totalFriends > 0 ? `(${totalFriends})` : ''}`,
    },
    { key: 'groups', label: locale === 'bn' ? 'গ্রুপ' : 'Groups' },
    ...(isOwner
      ? [
          {
            key: 'saved' as ProfileTab,
            label: locale === 'bn' ? 'সংরক্ষিত' : 'Saved',
          },
        ]
      : []),
  ];

  const renderTabSwitcherBar = (isStickyOverlay = false) => (
    <View
      style={{
        borderBottomWidth: 1,
        borderBottomColor: isDark ? '#393a3b' : '#e4e6eb',
        ...(Platform.OS === 'web' && !isStickyOverlay
          ? ({ position: 'sticky', top: 0, zIndex: 40 } as any)
          : undefined),
      }}
      className="bg-white dark:bg-[#18191a] py-2.5"
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          gap: 8,
          alignItems: 'center',
        }}
        className="w-full max-w-[768px] mx-auto"
      >
        {profileTabs.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <Pressable
              key={`${isStickyOverlay ? 'sticky' : 'inline'}-profile-tab-${tab.key}`}
              onPress={() => setActiveTab(tab.key)}
              className={`px-4 py-1.5 rounded-full active:opacity-80 ${
                isSelected ? 'bg-[#E7F3FF] dark:bg-[#1A3860]' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-[14px] font-bold ${
                  isSelected
                    ? 'text-[#0064E0] dark:text-[#2D88FF]'
                    : 'text-[#65676B] dark:text-[#B0B3B8]'
                }`}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <View className="flex-1 bg-white dark:bg-[#18191a] relative">
      {/* Pinned external tab switcher when scrolled past Cover + Header (zero ScrollView jitter) */}
      {Platform.OS !== 'web' && tabsBarOffsetY > 0 && (
        <Animated.View
          pointerEvents={isTabsPinned ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 40,
            opacity: scrollY.interpolate({
              inputRange: [tabsBarOffsetY - 1, tabsBarOffsetY],
              outputRange: [0, 1],
              extrapolate: 'clamp',
            }),
          }}
        >
          {renderTabSwitcherBar(true)}
        </Animated.View>
      )}

      <Animated.ScrollView
        className="flex-1 bg-white dark:bg-[#18191a]"
        contentContainerStyle={{ flexGrow: 1 }}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && h !== scrollViewportHeight) {
            setScrollViewportHeight(h);
          }
        }}
        onContentSizeChange={(_, contentHeight) => {
          if (
            Platform.OS !== 'web' &&
            scrollViewportHeight > 0 &&
            tabsBarOffsetY > 0 &&
            contentHeight - scrollViewportHeight < tabsBarOffsetY &&
            isTabsPinnedRef.current
          ) {
            const clampedY = Math.max(0, contentHeight - scrollViewportHeight);
            scrollY.setValue(clampedY);
            isTabsPinnedRef.current = false;
            setIsTabsPinned(false);
          }
        }}
        onScroll={
          Platform.OS !== 'web'
            ? Animated.event(
                [{ nativeEvent: { contentOffset: { y: scrollY } } }],
                {
                  useNativeDriver: true,
                  listener: (e: any) => {
                    const y = e?.nativeEvent?.contentOffset?.y ?? 0;
                    const nextPinned =
                      tabsBarOffsetY > 0 && y >= tabsBarOffsetY;
                    if (nextPinned !== isTabsPinnedRef.current) {
                      isTabsPinnedRef.current = nextPinned;
                      setIsTabsPinned(nextPinned);
                    }
                  },
                }
              )
            : undefined
        }
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled={true}
        overScrollMode="always"
        bounces={true}
        style={
          Platform.OS === 'web'
            ? ({
                scrollBehavior: 'smooth',
                WebkitOverflowScrolling: 'touch',
                overscrollBehaviorY: 'contain',
              } as any)
            : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#0866FF"
            colors={['#0866FF']}
          />
        }
      >
        {/* 1. Cover Photo Banner */}
        <View
          style={{ height: Platform.OS === 'web' ? undefined : 176 }}
          className="relative w-full h-44 sm:h-52 bg-[#e8dfd1] dark:bg-[#242526] overflow-hidden"
        >
          {(!showCustomCover || !coverLoaded) && (
            <Image
              source={DEFAULT_PROFILE_COVER}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          )}
          {showCustomCover && (
            <Pressable
              onPress={() => handleOpenPhotoPost('cover')}
              style={StyleSheet.absoluteFill}
              className="active:opacity-95"
            >
              <Image
                key={resolvedCoverUrl}
                source={{ uri: resolvedCoverUrl }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
                onLoad={() => setCoverLoaded(true)}
                onError={() => setCoverLoadFailed(true)}
              />
            </Pressable>
          )}

          {/* Back Button (if requested or viewing someone else) */}
          {showBackButton && (
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/');
                }
              }}
              className="absolute top-3 left-3 z-30 h-9 w-9 rounded-full bg-black/35 items-center justify-center active:scale-95"
            >
              <AppIcon android="arrow_back" size={20} color="#ffffff" />
            </Pressable>
          )}

          {/* Profile Management Menu Button (3 vertical dots) */}
          <Pressable
            onPress={() => setIsManagementDrawerOpen(true)}
            className="absolute top-3 right-3 z-30 h-9 w-9 rounded-full bg-black/35 items-center justify-center active:scale-95"
            accessibilityLabel={
              locale === 'bn' ? 'প্রোফাইল ব্যবস্থাপনা' : 'Profile Management'
            }
          >
            <AppIcon android="more_vert" size={20} color="#ffffff" />
          </Pressable>

          {/* Edit Cover Action Button for Owner */}
          {isOwner ? (
            <Pressable
              onPress={() => triggerPhotoPicker('cover')}
              disabled={isSavingPhoto}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              className="absolute bottom-3 right-3 z-30 h-9 w-9 rounded-full bg-black/35 items-center justify-center active:scale-90 active:opacity-75"
              accessibilityLabel={
                locale === 'bn' ? 'কভার ছবি পরিবর্তন' : 'Change cover photo'
              }
            >
              {isSavingPhoto && photoEditorMode === 'cover' ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <AppIcon
                  android="photo_camera"
                  size={16}
                  weight="semibold"
                  color="#ffffff"
                />
              )}
            </Pressable>
          ) : null}
        </View>

        {/* 2. Profile Details & Bio & Action Buttons (Hero Card) */}
        <View
          style={
            (displayUser as any).activeProfileTheme === 'NOOR_PROFILE_THEME'
              ? {
                  backgroundColor: isDark ? '#211c2d' : '#f5f0ff',
                  borderTopWidth: 2,
                  borderTopColor: isDark
                    ? 'rgba(167, 139, 250, 0.45)'
                    : 'rgba(139, 92, 246, 0.35)',
                }
              : undefined
          }
          className={`w-full max-w-[768px] mx-auto px-4 pb-4 border-b border-[#e4e6eb]/70 dark:border-[#393a3b]/70 items-center relative z-20 ${
            (displayUser as any).activeProfileTheme === 'NOOR_PROFILE_THEME'
              ? ''
              : 'bg-white dark:bg-[#18191a]'
          }`}
        >
          {(displayUser as any).activeProfileTheme === 'NOOR_PROFILE_THEME' ? (
            <NoorThemeAura isDark={isDark} />
          ) : null}
          {/* Centered Avatar overlapping Cover Banner with Symmetric Water-Level Green/White Ring */}
          {(() => {
            const completedSteps = [
              Boolean(displayUser.avatarUrl?.trim()),
              Boolean(displayUser.coverUrl?.trim()),
              Boolean(displayUser.bio?.trim()),
              Boolean(
                displayUser.location?.trim() ||
                displayUser.city?.trim() ||
                displayUser.state?.trim() ||
                displayUser.country?.trim()
              ),
              Boolean(displayUser.bloodGroup),
              Boolean(displayUser.emailVerified),
            ].filter(Boolean).length;
            const profileCompletionPct = Math.round((completedSteps / 6) * 100);
            const hasEmeraldFrame =
              (displayUser as any).activeAvatarFrame ===
                'EMERALD_AVATAR_FRAME' && isUserOnline(displayUser.id);
            const ringSize = 120;

            return (
              <View className="-mt-[60px] relative z-40 items-center">
                <View
                  style={[
                    { width: ringSize, height: ringSize },
                    hasEmeraldFrame
                      ? {
                          borderRadius: ringSize / 2,
                          shadowColor: '#10b981',
                          shadowOpacity: 0.4,
                          shadowRadius: 8,
                          elevation: 6,
                        }
                      : undefined,
                  ]}
                  className="relative items-center justify-center"
                >
                  {/* Circular C-Shaped Ring (or Equipped Emerald Avatar Frame) */}
                  <View
                    style={{
                      width: ringSize,
                      height: ringSize,
                      borderRadius: ringSize / 2,
                      backgroundColor: hasEmeraldFrame ? '#10b981' : '#ffffff',
                      borderWidth: hasEmeraldFrame ? 2.5 : 1,
                      borderColor: hasEmeraldFrame
                        ? '#34d399'
                        : isDark
                          ? 'rgba(255,255,255,0.18)'
                          : 'rgba(0,0,0,0.08)',
                      overflow: 'hidden',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {!hasEmeraldFrame && profileCompletionPct > 0 ? (
                      <View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: 0,
                          width: `${profileCompletionPct}%`,
                          backgroundColor: '#16a34a',
                        }}
                      />
                    ) : null}

                    {/* Clicking the photo itself opens its Facebook-style Post View */}
                    <Pressable
                      onPress={() => {
                        if (resolvedAvatarUrl) {
                          handleOpenPhotoPost('avatar');
                        }
                      }}
                      style={{ width: 109, height: 109, borderRadius: 54.5 }}
                      className="bg-primary-600 items-center justify-center overflow-hidden active:opacity-90"
                    >
                      {resolvedAvatarUrl ? (
                        <Image
                          source={{ uri: resolvedAvatarUrl }}
                          className="w-full h-full"
                          resizeMode="cover"
                        />
                      ) : (
                        <Text className="text-white text-4xl font-black">
                          {displayUser.name?.charAt(0)?.toUpperCase() || 'P'}
                        </Text>
                      )}
                    </Pressable>
                  </View>

                  {/* Clicking ONLY the camera icon triggers direct photo picker with reposition during upload */}
                  {isOwner && (
                    <Pressable
                      onPress={() => triggerPhotoPicker('avatar')}
                      disabled={isSavingPhoto}
                      className={`absolute bottom-0.5 right-0.5 z-20 h-8 w-8 rounded-full items-center justify-center ${
                        resolvedAvatarUrl
                          ? 'bg-black/35 active:scale-90 active:opacity-75'
                          : 'bg-primary-600 border-2 border-white dark:border-[#242526] active:scale-95'
                      }`}
                    >
                      {isSavingPhoto && photoEditorMode === 'avatar' ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <AppIcon
                          android="photo_camera"
                          size={13}
                          weight="semibold"
                          color="#ffffff"
                        />
                      )}
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })()}

          {/* Name & Verification Badge */}
          <View className="flex-row items-center justify-center gap-1.5 mt-3">
            <Text className="text-2xl sm:text-3xl font-black text-[#050505] dark:text-[#e4e6eb] tracking-tight text-center">
              {displayUser.name}
            </Text>
            <View style={{ transform: [{ translateY: 1 }] }}>
              <AppIcon
                android="verified_user"
                size={18}
                color={
                  displayUser.userStatus === 'VERIFIED'
                    ? theme === 'dark'
                      ? '#22c55e'
                      : '#16a34a'
                    : displayUser.userStatus === 'PREMIUM'
                      ? '#d97706'
                      : theme === 'dark'
                        ? '#b0b3b8'
                        : '#65676b'
                }
              />
            </View>
          </View>

          {/* All Badges & Action Pills in One Unified Flex Row */}
          {((isOwner && !displayUser.emailVerified) ||
            typeof (displayUser as any).points === 'number' ||
            (displayUser.badges &&
              displayUser.badges.some(
                (b: UserBadge) =>
                  b.name !== 'STANDARD MEMBER' &&
                  b.name !== 'NON VERIFIED' &&
                  b.name !== 'VERIFIED'
              ))) && (
            <View className="flex-row flex-wrap items-center justify-center gap-1.5 mt-2.5">
              {/* Mandatory Gmail Verify Shortcut Pill for Owner */}
              {isOwner && !displayUser.emailVerified ? (
                <Pressable
                  onPress={() => router.push('/settings/profile' as any)}
                  style={{
                    backgroundColor: isDark
                      ? 'rgba(22, 163, 74, 0.14)'
                      : '#f0fdf4',
                    borderColor: isDark ? 'rgba(34, 197, 94, 0.35)' : '#bbf7d0',
                  }}
                  className="px-2.5 py-1 rounded-full border flex-row items-center gap-1 active:opacity-80"
                >
                  <AppIcon
                    android="mail"
                    size={13}
                    color={isDark ? '#4ade80' : '#16a34a'}
                  />
                  <Text className="text-[12px] font-bold text-green-700 dark:text-green-400">
                    {locale === 'bn'
                      ? 'জিমেইল ভেরিফাই (+৩০ pts)'
                      : 'Verify Gmail (+30 pts)'}
                  </Text>
                </Pressable>
              ) : null}

              {/* Points Pill */}
              {typeof (displayUser as any).points === 'number' ? (
                <Pressable
                  onPress={() => {
                    if (isOwner) router.push('/points' as any);
                  }}
                  style={{
                    backgroundColor: isDark
                      ? 'rgba(245, 158, 11, 0.16)'
                      : '#fffbeb',
                    borderColor: isDark
                      ? 'rgba(245, 158, 11, 0.35)'
                      : '#fde68a',
                  }}
                  className="px-2.5 py-1 rounded-full border flex-row items-center gap-1 active:opacity-80"
                >
                  <AppIcon android="auto_awesome" size={13} color="#d97706" />
                  <Text className="text-[12px] font-bold text-amber-700 dark:text-amber-300">
                    {(displayUser as any).points}{' '}
                    {locale === 'bn' ? 'পয়েন্ট' : 'pts'}
                  </Text>
                </Pressable>
              ) : null}

              {/* Dynamic Community Badges */}
              {displayUser.badges
                ?.filter(
                  (b: UserBadge) =>
                    b.name !== 'STANDARD MEMBER' &&
                    b.name !== 'NON VERIFIED' &&
                    b.name !== 'VERIFIED'
                )
                .map((b: UserBadge) => (
                  <View
                    key={b.id || b.name}
                    className="flex-row items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 border border-emerald-200 dark:border-emerald-800"
                  >
                    <AppIcon android="how_to_reg" size={13} color="#059669" />
                    <Text className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300">
                      {b.name}
                    </Text>
                  </View>
                ))}
            </View>
          )}

          {/* Bio Section */}
          <View className="w-full max-w-md mt-2.5 items-center">
            {isEditingBio && isOwner ? (
              <View className="w-full rounded-2xl bg-[#e6e9ef] dark:bg-[#3a3b3c]/60 p-3 border border-[#e4e6eb] dark:border-[#393a3b]">
                <TextInput
                  value={bioInput}
                  onChangeText={setBioInput}
                  maxLength={160}
                  placeholder="Spreading peace, one good deed at a time."
                  placeholderTextColor="#65676b"
                  multiline
                  numberOfLines={3}
                  className="w-full rounded-xl border border-primary-300 dark:border-primary-700 bg-white dark:bg-[#242526] p-3 text-[14.5px] text-[#050505] dark:text-[#e4e6eb] text-center"
                />
                <View className="flex-row items-center justify-between mt-2 px-1">
                  <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8]">
                    {bioInput.length}/160
                  </Text>
                  <View className="flex-row items-center gap-2">
                    <Pressable
                      onPress={handleCancelBio}
                      disabled={isSavingBio}
                      className="rounded-xl border border-[#e4e6eb] dark:border-[#393a3b] px-3.5 py-1.5 bg-white dark:bg-[#242526]"
                    >
                      <Text className="text-[13px] font-bold text-[#65676b] dark:text-[#b0b3b8]">
                        {locale === 'bn' ? 'বাতিল' : 'Cancel'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleSaveBio}
                      disabled={isSavingBio}
                      className="rounded-xl px-4 py-1.5 bg-primary-600 flex-row items-center gap-1 shadow-sm"
                    >
                      {isSavingBio ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <>
                          <AppIcon android="check" size={15} color="#ffffff" />
                          <Text className="text-[13px] font-bold text-white">
                            {locale === 'bn' ? 'সংরক্ষণ' : 'Save'}
                          </Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : (
              <View className="flex-row items-center justify-center flex-wrap gap-1.5 px-4">
                <Text className="text-[15px] sm:text-[16px] text-[#1e2329] dark:text-[#e4e6eb] text-center leading-[23px] font-normal">
                  {displayUser.bio?.trim() ||
                    'Spreading peace, one good deed at a time.'}
                </Text>
                {isOwner && (
                  <Pressable
                    onPress={() => {
                      setBioInput(displayUser.bio || '');
                      setIsEditingBio(true);
                    }}
                    hitSlop={8}
                    className="p-1 rounded-full active:scale-90"
                  >
                    <AppIcon android="edit" size={14} color="#0866FF" />
                  </Pressable>
                )}
              </View>
            )}
          </View>

          {/* Visitor Profile: Friendship & Message Action Buttons */}
          {!isOwner && (
            <View className="flex-row items-center justify-center gap-2 mt-4 flex-wrap">
              <>
                {friendshipStatus === 'NONE' && (
                  <Pressable
                    onPress={handleAddFriend}
                    disabled={isFriendActionLoading}
                    className="flex-row items-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2 shadow-sm active:scale-95"
                  >
                    {isFriendActionLoading ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <>
                        <AppIcon
                          android="person_add"
                          size={16}
                          color="#ffffff"
                        />
                        <Text className="text-xs font-bold text-white">
                          {locale === 'bn' ? 'বন্ধু যুক্ত করুন' : 'Add Friend'}
                        </Text>
                      </>
                    )}
                  </Pressable>
                )}

                {friendshipStatus === 'PENDING_SENT' && (
                  <Pressable
                    key="btn-pending-sent"
                    onPress={handleCancelRequest}
                    disabled={isFriendActionLoading}
                    className="flex-row items-center gap-1.5 rounded-xl border border-[#e4e6eb] dark:border-[#393a3b] bg-[#e6e9ef] dark:bg-[#3a3b3c] px-4 py-2 active:scale-95"
                  >
                    {isFriendActionLoading ? (
                      <ActivityIndicator size="small" color="#65676b" />
                    ) : (
                      <>
                        <AppIcon android="cancel" size={15} color="#65676b" />
                        <Text className="text-xs font-bold text-[#050505] dark:text-[#e4e6eb]">
                          {locale === 'bn' ? 'অনুরোধ বাতিল' : 'Cancel Request'}
                        </Text>
                      </>
                    )}
                  </Pressable>
                )}

                {friendshipStatus === 'PENDING_RECEIVED' && (
                  <>
                    <Pressable
                      key="btn-accept-request"
                      onPress={handleAcceptRequest}
                      disabled={isFriendActionLoading}
                      className="flex-row items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 active:scale-95"
                    >
                      {isFriendActionLoading ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <>
                          <AppIcon android="check" size={15} color="#ffffff" />
                          <Text className="text-xs font-bold text-white">
                            {locale === 'bn' ? 'গ্রহণ করুন' : 'Accept'}
                          </Text>
                        </>
                      )}
                    </Pressable>

                    <Pressable
                      key="btn-reject-request"
                      onPress={handleRejectRequest}
                      disabled={isFriendActionLoading}
                      className="flex-row items-center gap-1.5 rounded-xl border border-[#e4e6eb] dark:border-[#393a3b] bg-[#e6e9ef] dark:bg-[#3a3b3c] px-3.5 py-2 active:scale-95"
                    >
                      <AppIcon android="close" size={15} color="#65676b" />
                      <Text className="text-xs font-bold text-[#65676b] dark:text-[#b0b3b8]">
                        {locale === 'bn' ? 'মুছুন' : 'Delete'}
                      </Text>
                    </Pressable>
                  </>
                )}

                {friendshipStatus === 'FRIENDS' && (
                  <Pressable
                    key="btn-unfriend"
                    onPress={() => setUnfriendConfirmVisible(true)}
                    disabled={isFriendActionLoading}
                    className="flex-row items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 px-4 py-2 active:scale-95"
                  >
                    <AppIcon android="how_to_reg" size={16} color="#059669" />
                    <Text className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {locale === 'bn' ? 'বন্ধু ✓' : 'Friends ✓'}
                    </Text>
                  </Pressable>
                )}

                {/* Message button */}
                {isAuthenticated && (
                  <Pressable
                    key="btn-message"
                    onPress={handleMessagePress}
                    className="flex-row items-center gap-1.5 rounded-xl bg-[#e4e6eb] dark:bg-[#3a3b3c] px-4 py-2 active:scale-95"
                  >
                    <AppIcon android="chat_bubble" size={15} color="#050505" />
                    <Text className="text-xs font-bold text-[#050505] dark:text-[#e4e6eb]">
                      {locale === 'bn' ? 'মেসেজ' : 'Message'}
                    </Text>
                  </Pressable>
                )}
              </>
            </View>
          )}
        </View>

        {/* 3. Segmented Tab Switcher (measured in-flow for seamless pinned overlay) */}
        <View
          onLayout={(e) => {
            const y = Math.round(e.nativeEvent.layout.y);
            if (y > 0 && Math.abs(y - tabsBarOffsetY) > 1) {
              setTabsBarOffsetY(y);
            }
          }}
        >
          {renderTabSwitcherBar(false)}
        </View>

        {/* 4. Tab Contents */}
        <View className="w-full max-w-[768px] mx-auto px-0 pb-0 mt-1 flex-1">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <View className="bg-white dark:bg-[#18191a]">
              {/* 1. At a glance / Intro */}
              <View className="px-4 py-4">
                <View className="flex-row items-center justify-between mb-3.5">
                  <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                    {locale === 'bn' ? 'এক নজরে' : 'Intro'}
                  </Text>
                  {isOwner ? (
                    <Pressable
                      onPress={() => router.push('/settings/profile')}
                      hitSlop={8}
                      className="active:opacity-70"
                    >
                      <Text className="text-[14px] font-semibold text-[#0064E0] dark:text-[#2D88FF]">
                        {locale === 'bn' ? 'সম্পাদনা' : 'See all'}
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable hitSlop={8} className="active:opacity-70">
                      <Text className="text-[14px] font-semibold text-[#0064E0] dark:text-[#2D88FF]">
                        {locale === 'bn' ? 'সব দেখুন' : 'See all'}
                      </Text>
                    </Pressable>
                  )}
                </View>

                <View className="space-y-3 gap-3">
                  {/* Username */}
                  {Boolean(displayUser.username) ? (
                    <View className="flex-row items-center gap-3">
                      <AppIcon
                        android="account_circle"
                        size={20}
                        color="#65676B"
                      />
                      <Text className="text-[15px] sm:text-[15.5px] text-[#050505] dark:text-[#e4e6eb]">
                        {locale === 'bn' ? 'ইউজারনেম: ' : 'Username: '}
                        <Text className="font-bold">
                          @{displayUser.username}
                        </Text>
                      </Text>
                    </View>
                  ) : null}

                  {/* Location */}
                  {Boolean(displayUser.location) ? (
                    <View className="flex-row items-center gap-3">
                      <AppIcon
                        android="location_on"
                        size={20}
                        color="#65676B"
                      />
                      <Text className="text-[15px] sm:text-[15.5px] text-[#050505] dark:text-[#e4e6eb]">
                        {locale === 'bn' ? 'বাসস্থান ' : 'Lives in '}
                        <Text className="font-bold">
                          {displayUser.location}
                        </Text>
                      </Text>
                    </View>
                  ) : null}

                  {/* Blood Group */}
                  {Boolean(bloodGroupLabel) ? (
                    <View className="flex-row items-center gap-3">
                      <AppIcon android="water_drop" size={20} color="#e11d48" />
                      <Text className="text-[15px] sm:text-[15.5px] text-[#050505] dark:text-[#e4e6eb]">
                        {locale === 'bn' ? 'রক্তের গ্রুপ: ' : 'Blood Group: '}
                        <Text className="font-bold text-rose-600 dark:text-rose-400">
                          {bloodGroupLabel}
                        </Text>
                      </Text>
                    </View>
                  ) : null}

                  {/* Joined Date */}
                  <View className="flex-row items-center gap-3">
                    <AppIcon android="schedule" size={20} color="#65676B" />
                    <Text className="text-[15px] sm:text-[15.5px] text-[#050505] dark:text-[#e4e6eb]">
                      {locale === 'bn' ? 'যুক্ত হয়েছেন ' : 'Joined '}
                      <Text className="font-bold">
                        {formatProfileDate(displayUser.createdAt, locale)}
                      </Text>
                    </Text>
                  </View>
                </View>
              </View>

              {/* Divider */}
              <View className="h-[1px] bg-[#e4e6eb]/70 dark:bg-[#393a3b]/70 mx-4 my-1" />

              {/* 2. Friends Section (Horizontal Circular Avatars) */}
              <View className="px-4 py-3">
                <View className="flex-row items-center justify-between mb-3.5">
                  <View>
                    <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                      {locale === 'bn' ? 'বন্ধুরা' : 'Friends'}
                    </Text>
                    {totalFriends > 0 && (
                      <Text className="text-[12.5px] text-[#65676B] dark:text-[#B0B3B8] mt-0.5">
                        {totalFriends}{' '}
                        {locale === 'bn'
                          ? 'জন বন্ধু'
                          : totalFriends === 1
                            ? 'friend'
                            : 'friends'}
                      </Text>
                    )}
                  </View>
                  {friends.length > 0 && (
                    <Pressable
                      onPress={() => setActiveTab('friends')}
                      hitSlop={8}
                      className="active:opacity-70"
                    >
                      <Text className="text-[14px] font-semibold text-[#0064E0] dark:text-[#2D88FF]">
                        {locale === 'bn' ? 'সব দেখুন' : 'See all'}
                      </Text>
                    </Pressable>
                  )}
                </View>

                {isFriendsLoading ? (
                  <View className="flex-row gap-3.5 pt-1">
                    {[1, 2, 3, 4].map((i) => (
                      <View
                        key={i}
                        className="items-center space-y-1.5 gap-1.5"
                        style={{ width: 68 }}
                      >
                        <Skeleton
                          style={{ width: 56, height: 56, borderRadius: 28 }}
                        />
                        <Skeleton className="h-3 w-14 rounded-md" />
                        <Skeleton className="h-2.5 w-11 rounded-md" />
                      </View>
                    ))}
                  </View>
                ) : friends.length === 0 ? (
                  <View className="py-4 items-center justify-center">
                    <AppIcon android="group" size={28} color="#65676b" />
                    <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] mt-2 font-medium">
                      {locale === 'bn'
                        ? 'এখনো কোনো বন্ধু যুক্ত নেই'
                        : 'No friends yet'}
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 14, paddingRight: 16 }}
                    className="pt-1 pb-1"
                  >
                    {friends.slice(0, 10).map((f) => (
                      <Pressable
                        key={f.id}
                        onPress={() =>
                          router.push(`/${f.user.username}` as any)
                        }
                        className="items-center active:opacity-80"
                        style={{ width: 68 }}
                      >
                        <View
                          style={{ width: 56, height: 56, borderRadius: 28 }}
                          className="bg-primary-100 dark:bg-primary-900/40 border border-[#e4e6eb] dark:border-[#393a3b] overflow-hidden items-center justify-center shadow-xs"
                        >
                          {f.user.avatar || (f.user as any).avatarUrl ? (
                            <Image
                              source={{
                                uri: normalizeMediaUrl(
                                  f.user.avatar || (f.user as any).avatarUrl
                                ),
                              }}
                              style={{
                                width: 56,
                                height: 56,
                                borderRadius: 28,
                              }}
                              resizeMode="cover"
                            />
                          ) : (
                            <Text className="text-primary-700 dark:text-primary-300 font-bold text-xl">
                              {f.user.name?.charAt(0)?.toUpperCase() || 'U'}
                            </Text>
                          )}
                        </View>
                        <Text
                          numberOfLines={2}
                          className="text-[13px] font-semibold text-[#050505] dark:text-[#e4e6eb] mt-1.5 text-center leading-tight w-full"
                        >
                          {f.user.name}
                        </Text>
                        <Text
                          numberOfLines={1}
                          className="text-[11px] text-[#65676B] dark:text-[#B0B3B8] text-center w-full mt-0.5"
                        >
                          @{f.user.username}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>

              {/* Divider */}
              <View className="h-[1px] bg-[#e4e6eb]/70 dark:bg-[#393a3b]/70 mx-4 my-1" />

              {/* 3. Groups Section */}
              {groups.length > 0 && (
                <>
                  <View className="px-4 py-3">
                    <View className="flex-row items-center justify-between mb-3.5">
                      <View>
                        <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                          {locale === 'bn' ? 'গ্রুপসমূহ' : 'Groups'}
                        </Text>
                        <Text className="text-[12.5px] text-[#65676B] dark:text-[#B0B3B8] mt-0.5">
                          {groups.length}{' '}
                          {locale === 'bn'
                            ? 'টি গ্রুপ'
                            : groups.length === 1
                              ? 'group'
                              : 'groups'}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => setActiveTab('groups')}
                        hitSlop={8}
                        className="active:opacity-70"
                      >
                        <Text className="text-[14px] font-semibold text-[#0064E0] dark:text-[#2D88FF]">
                          {locale === 'bn' ? 'সব দেখুন' : 'See all'}
                        </Text>
                      </Pressable>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 14, paddingRight: 16 }}
                      className="pt-1 pb-1"
                    >
                      {groups.slice(0, 8).map((group) => (
                        <Pressable
                          key={group.id}
                          onPress={() => {
                            const targetKey = group.slug || group.id;
                            queryCache.set(
                              `group:detail:${targetKey}`,
                              isOwner
                                ? group
                                : { ...group, membership: undefined }
                            );
                            router.push(`/group/${targetKey}` as any);
                          }}
                          className="items-center active:opacity-80"
                          style={{ width: 80 }}
                        >
                          <View className="h-16 w-16 rounded-2xl bg-teal-500 overflow-hidden items-center justify-center border border-[#e4e6eb] dark:border-[#393a3b]">
                            {group.avatarUrl ? (
                              <Image
                                source={{
                                  uri: normalizeMediaUrl(group.avatarUrl),
                                }}
                                className="w-full h-full"
                                resizeMode="cover"
                              />
                            ) : (
                              <Text className="text-white font-bold text-base">
                                {group.name?.charAt(0) || 'G'}
                              </Text>
                            )}
                          </View>
                          <Text
                            numberOfLines={1}
                            className="text-[13px] font-semibold text-[#050505] dark:text-[#e4e6eb] mt-1.5 text-center w-full"
                          >
                            {group.name}
                          </Text>
                          <Text
                            numberOfLines={1}
                            className="text-[11px] text-[#65676B] dark:text-[#B0B3B8] text-center w-full mt-0.5"
                          >
                            {group.memberCount}{' '}
                            {locale === 'bn' ? 'সদস্য' : 'members'}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>

                  {/* Divider */}
                  <View className="h-[1px] bg-[#e4e6eb]/70 dark:bg-[#393a3b]/70 mx-4 my-1" />
                </>
              )}

              {/* 4. Recent Posts Section */}
              <View className="mt-2">
                <View className="px-4 py-2.5">
                  <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                    {locale === 'bn' ? 'সাম্প্রতিক পোস্ট' : 'Recent Posts'}
                  </Text>
                </View>

                {isPostsLoading ? (
                  <View className="space-y-2 gap-2 mt-1">
                    <PostCardSkeleton />
                    <PostCardSkeleton />
                  </View>
                ) : posts.length === 0 ? (
                  <View className="p-6 items-center justify-center">
                    <AppIcon android="article" size={28} color="#65676b" />
                    <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] mt-2 font-medium">
                      {locale === 'bn'
                        ? 'এখনো কোনো পোস্ট নেই'
                        : 'No posts published yet'}
                    </Text>
                  </View>
                ) : (
                  <View className="space-y-2 gap-2 mt-1">
                    {posts.slice(0, 5).map((post) => (
                      <View
                        key={post.id}
                        className="border-y border-[#e4e6eb]/70 dark:border-[#393a3b]/70 bg-white dark:bg-[#18191a] overflow-hidden"
                      >
                        <FeedPostCard post={post} />
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          )}

          {/* POSTS TAB */}
          {activeTab === 'posts' && (
            <View className="space-y-2 gap-2 bg-white dark:bg-[#18191a] flex-1">
              {isPostsLoading ? (
                <>
                  <PostCardSkeleton />
                  <PostCardSkeleton />
                  <PostCardSkeleton />
                </>
              ) : posts.length === 0 ? (
                <View className="flex-1 min-h-[320px] bg-white dark:bg-[#18191a] p-8 items-center justify-center">
                  <AppIcon android="article" size={38} color="#65676b" />
                  <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] mt-3">
                    {locale === 'bn' ? 'কোনো পোস্ট নেই' : 'No Posts Found'}
                  </Text>
                  <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] text-center mt-1">
                    {locale === 'bn'
                      ? 'এই ব্যবহারকারী এখনো কোনো পোস্ট শেয়ার করেননি।'
                      : 'This user has not published any posts yet.'}
                  </Text>
                </View>
              ) : (
                posts.map((post) => (
                  <View
                    key={post.id}
                    className="border-y border-[#e4e6eb]/70 dark:border-[#393a3b]/70 bg-white dark:bg-[#18191a] overflow-hidden"
                  >
                    <FeedPostCard post={post} />
                  </View>
                ))
              )}
            </View>
          )}

          {/* FRIENDS TAB */}
          {activeTab === 'friends' && (
            <View className="bg-white dark:bg-[#18191a] flex-1">
              {isFriendsLoading ? (
                <View className="p-4 space-y-2 gap-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <View
                      key={i}
                      className="flex-row items-center justify-between p-2.5 rounded-xl bg-[#e6e9ef]/60 dark:bg-[#3a3b3c]/40"
                    >
                      <View className="flex-row items-center gap-3 flex-1 pr-2">
                        <Skeleton className="h-11 w-11 rounded-full" />
                        <View className="flex-1 space-y-1.5 gap-1.5">
                          <Skeleton className="h-3.5 w-32 rounded-md" />
                          <Skeleton className="h-2.5 w-24 rounded-md" />
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ) : friends.length === 0 ? (
                <View className="flex-1 min-h-[320px] bg-white dark:bg-[#18191a] p-8 items-center justify-center">
                  <AppIcon android="group" size={38} color="#65676b" />
                  <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] mt-3">
                    {locale === 'bn' ? 'কোনো বন্ধু নেই' : 'No Friends Found'}
                  </Text>
                  <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] text-center mt-1">
                    {locale === 'bn'
                      ? 'এখনো কোনো বন্ধু যুক্ত নেই।'
                      : 'No connected friends found.'}
                  </Text>
                </View>
              ) : (
                <View className="px-4 pt-4 pb-1 sm:px-5 sm:pt-5 sm:pb-1">
                  <View className="flex-row items-center justify-between pb-3 mb-2.5 border-b border-[#e6e9ef] dark:border-[#393a3b]">
                    <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                      {locale === 'bn' ? 'সকল বন্ধু' : 'All Friends'} (
                      {totalFriends})
                    </Text>
                  </View>
                  <View className="space-y-1.5 gap-1.5">
                    {friends.map((item) => (
                      <Pressable
                        key={item.id}
                        onPress={() =>
                          router.push(`/${item.user.username}` as any)
                        }
                        className="flex-row items-center justify-between p-3 rounded-2xl active:bg-[#f0f2f5] dark:active:bg-[#2e2f30]"
                      >
                        <View className="flex-row items-center gap-3 flex-1 pr-2">
                          <UserAvatar
                            avatarUrl={
                              item.user.avatar || (item.user as any).avatarUrl
                            }
                            name={item.user.name}
                            size="md"
                          />
                          <View className="flex-1 min-w-0">
                            <Text
                              numberOfLines={1}
                              className="text-[15px] font-bold text-[#050505] dark:text-[#e4e6eb]"
                            >
                              {item.user.name}
                            </Text>
                            <Text className="text-[13px] text-[#65676b] dark:text-[#b0b3b8] truncate mt-0.5">
                              @{item.user.username}
                              {item.user.location
                                ? ` • ${item.user.location}`
                                : ''}
                            </Text>
                          </View>
                        </View>
                        <AppIcon
                          android="chevron_right"
                          size={18}
                          color="#65676b"
                        />
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* GROUPS TAB */}
          {activeTab === 'groups' && (
            <View className="bg-white dark:bg-[#18191a] flex-1">
              {isGroupsLoading ? (
                <View className="p-4 space-y-2 gap-2">
                  {[1, 2, 3, 4].map((i) => (
                    <View
                      key={i}
                      className="flex-row items-center justify-between p-2.5 rounded-xl bg-[#e6e9ef]/60 dark:bg-[#3a3b3c]/40"
                    >
                      <View className="flex-row items-center gap-3 flex-1 pr-2">
                        <Skeleton className="h-11 w-11 rounded-xl" />
                        <View className="flex-1 space-y-1.5 gap-1.5">
                          <Skeleton className="h-3.5 w-36 rounded-md" />
                          <Skeleton className="h-2.5 w-24 rounded-md" />
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ) : groups.length === 0 ? (
                <View className="flex-1 min-h-[320px] bg-white dark:bg-[#18191a] p-8 items-center justify-center">
                  <AppIcon android="groups" size={38} color="#65676b" />
                  <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] mt-3">
                    {locale === 'bn' ? 'কোনো গ্রুপ নেই' : 'No Groups Found'}
                  </Text>
                  <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] text-center mt-1">
                    {locale === 'bn'
                      ? 'এই ব্যবহারকারী এখনো কোনো গ্রুপে যুক্ত হননি।'
                      : 'This user has not joined any groups yet.'}
                  </Text>
                </View>
              ) : (
                <View className="px-4 pt-4 pb-1 sm:px-5 sm:pt-5 sm:pb-1">
                  <View className="flex-row items-center justify-between pb-3 mb-2.5 border-b border-[#e6e9ef] dark:border-[#393a3b]">
                    <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                      {locale === 'bn' ? 'গ্রুপসমূহ' : 'Groups'} (
                      {groups.length})
                    </Text>
                  </View>
                  <View className="space-y-1.5 gap-1.5">
                    {groups.map((g) => (
                      <Pressable
                        key={g.id}
                        onPress={() => {
                          const targetKey = g.slug || g.id;
                          queryCache.set(
                            `group:detail:${targetKey}`,
                            isOwner ? g : { ...g, membership: undefined }
                          );
                          router.push(`/group/${targetKey}` as any);
                        }}
                        className="flex-row items-center justify-between p-3 rounded-2xl active:bg-[#f0f2f5] dark:active:bg-[#2e2f30]"
                      >
                        <View className="flex-row items-center gap-3 flex-1 pr-2">
                          <View className="h-12 w-12 rounded-2xl bg-teal-500 items-center justify-center overflow-hidden border border-[#e4e6eb] dark:border-[#393a3b]">
                            {g.avatarUrl ? (
                              <Image
                                source={{ uri: normalizeMediaUrl(g.avatarUrl) }}
                                className="w-full h-full"
                                resizeMode="cover"
                              />
                            ) : (
                              <Text className="text-white font-bold text-base">
                                {g.name?.charAt(0) || 'G'}
                              </Text>
                            )}
                          </View>
                          <View className="flex-1 min-w-0">
                            <Text
                              numberOfLines={1}
                              className="text-[15px] font-bold text-[#050505] dark:text-[#e4e6eb]"
                            >
                              {g.name}
                            </Text>
                            <Text className="text-[13px] text-[#65676b] dark:text-[#b0b3b8] truncate mt-0.5">
                              {g.memberCount}{' '}
                              {locale === 'bn' ? 'জন সদস্য' : 'members'} •{' '}
                              {g.visibility === 'PUBLIC'
                                ? locale === 'bn'
                                  ? 'পাবলিক'
                                  : 'Public'
                                : locale === 'bn'
                                  ? 'প্রাইভেট'
                                  : 'Private'}
                            </Text>
                          </View>
                        </View>
                        <AppIcon
                          android="chevron_right"
                          size={18}
                          color="#65676b"
                        />
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* SAVED TAB (Owner only) */}
          {activeTab === 'saved' && isOwner && (
            <View className="bg-white dark:bg-[#18191a] flex-1">
              {isSavedLoading ? (
                <View className="p-4 space-y-2.5 gap-2.5">
                  {[1, 2, 3].map((i) => (
                    <View
                      key={i}
                      className="p-3 rounded-xl bg-[#e6e9ef]/60 dark:bg-[#3a3b3c]/40 border border-[#e4e6eb] dark:border-[#393a3b] space-y-2 gap-2"
                    >
                      <View className="flex-row items-center justify-between">
                        <Skeleton className="h-3.5 w-16 rounded-md" />
                        <Skeleton className="h-3.5 w-12 rounded-full" />
                      </View>
                      <Skeleton className="h-3.5 w-4/5 rounded-md" />
                    </View>
                  ))}
                </View>
              ) : savedItems.length === 0 ? (
                <View className="flex-1 min-h-[320px] bg-white dark:bg-[#18191a] p-8 items-center justify-center">
                  <AppIcon android="bookmark" size={38} color="#65676b" />
                  <Text className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] mt-3">
                    {locale === 'bn'
                      ? 'কোনো সংরক্ষিত আইটেম নেই'
                      : 'No Saved Items'}
                  </Text>
                  <Text className="text-xs text-[#65676b] dark:text-[#b0b3b8] text-center mt-1">
                    {locale === 'bn'
                      ? 'আপনার সংরক্ষিত কোনো আইটেম পাওয়া যায়নি।'
                      : 'You have not saved any items yet.'}
                  </Text>
                </View>
              ) : (
                <View className="px-4 pt-4 pb-1 sm:px-5 sm:pt-5 sm:pb-1">
                  <View className="flex-row items-center justify-between pb-3 mb-2.5 border-b border-[#e6e9ef] dark:border-[#393a3b]">
                    <Text className="text-[18px] sm:text-[19px] font-bold text-[#050505] dark:text-white tracking-tight">
                      {locale === 'bn' ? 'সংরক্ষিত আইটেম' : 'Saved Items'} (
                      {savedItems.length})
                    </Text>
                    <Pressable
                      onPress={() => router.push('/saved')}
                      className="px-3 py-1.5 rounded-lg bg-primary-50 dark:bg-primary-950/60"
                    >
                      <Text className="text-[13px] font-bold text-primary-600 dark:text-primary-400">
                        {locale === 'bn' ? 'সম্পূর্ণ পাতা' : 'Full Page'}
                      </Text>
                    </Pressable>
                  </View>
                  <View className="space-y-2.5 gap-2.5">
                    {savedItems.map((item) => (
                      <Pressable
                        key={item.id}
                        onPress={() => router.push('/saved')}
                        className="p-3.5 rounded-2xl border border-[#e4e6eb] dark:border-[#393a3b] active:bg-[#f0f2f5] dark:active:bg-[#2e2f30]"
                      >
                        <View className="flex-row items-center justify-between mb-1">
                          <View className="flex-row items-center gap-1.5">
                            <AppIcon
                              android={
                                item.type === 'DUA' ? 'menu_book' : 'article'
                              }
                              size={14}
                              color="#0866FF"
                            />
                            <Text className="text-[11px] font-bold text-primary-600 dark:text-primary-400">
                              {item.type}
                            </Text>
                          </View>
                          {Boolean(item.timeSlot) ? (
                            <View className="rounded-full bg-purple-50 dark:bg-purple-950/60 px-2 py-0.5">
                              <Text className="text-[10px] font-bold text-purple-700 dark:text-purple-300">
                                {item.timeSlot}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text
                          numberOfLines={2}
                          className="text-xs font-semibold text-[#050505] dark:text-[#e4e6eb] mt-0.5"
                        >
                          {item.dua?.title ||
                            item.content ||
                            item.dua?.meaning ||
                            'Saved item'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}
        </View>
      </Animated.ScrollView>

      {/* Unfriend Confirm Dialog */}
      <ConfirmDialog
        isOpen={unfriendConfirmVisible}
        onClose={() => setUnfriendConfirmVisible(false)}
        onConfirm={handleConfirmUnfriend}
        title={locale === 'bn' ? 'বন্ধু তালিকা থেকে বাদ দিন' : 'Remove Friend'}
        description={
          locale === 'bn'
            ? `আপনি কি নিশ্চিত যে আপনি ${displayUser.name}-কে আপনার বন্ধু তালিকা থেকে বাদ দিতে চান?`
            : `Are you sure you want to remove ${displayUser.name} from your friends?`
        }
        confirmText={locale === 'bn' ? 'বাদ দিন' : 'Unfriend'}
        cancelText={locale === 'bn' ? 'বাতিল' : 'Cancel'}
        variant="danger"
        isLoading={isFriendActionLoading}
      />

      {/* Interactive Cover & Profile Photo Editor Modal (Reposition & Resize) */}
      <PhotoEditorModal
        isOpen={isPhotoEditorOpen}
        mode={photoEditorMode}
        imageSrc={photoEditorSrc}
        isSaving={isSavingPhoto}
        onClose={() => {
          if (!isSavingPhoto) {
            setIsPhotoEditorOpen(false);
          }
        }}
        onPickAnother={() => triggerPhotoPicker(photoEditorMode)}
        onSave={handleSaveEditedPhoto}
      />

      {/* Profile Management Right Side Drawer */}
      <Modal
        visible={isManagementDrawerOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="none"
        onRequestClose={closeManagementDrawer}
      >
        <View style={{ flex: 1 }}>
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
              onPress={closeManagementDrawer}
              accessibilityLabel={
                locale === 'bn' ? 'ড্রয়ার বন্ধ করুন' : 'Close drawer'
              }
            />

            {/* Right Sliding Drawer Panel stops above the system navigation bar */}
            <Animated.View
              style={[
                {
                  transform: [{ translateX: slideAnim }],
                  backgroundColor: theme === 'dark' ? '#242526' : '#ffffff',
                  height: '100%',
                  paddingTop: appTopStart,
                },
              ]}
              className="w-[86%] sm:w-[380px] max-w-[92%] border-l border-[#e4e6eb] dark:border-[#393a3b] shadow-2xl flex-col select-none overflow-hidden"
            >
              {/* Drawer Header */}
              <View className="flex-row items-center justify-between px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#393a3b]">
                <View className="flex-row items-center gap-2">
                  <AppIcon
                    android="more_vert"
                    size={20}
                    color={theme === 'dark' ? '#e4e6eb' : '#050505'}
                  />
                  <Text className="text-[17.5px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                    {locale === 'bn'
                      ? 'প্রোফাইল পরিচালনা'
                      : 'Profile Management'}
                  </Text>
                </View>

                {/* Close Button */}
                <Pressable
                  onPress={closeManagementDrawer}
                  hitSlop={6}
                  className="h-9 w-9 items-center justify-center rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] active:bg-[#e4e6eb] dark:active:bg-[#4e4f50]"
                  accessibilityLabel={locale === 'bn' ? 'বন্ধ করুন' : 'Close'}
                >
                  <AppIcon
                    android="close"
                    size={20}
                    color={theme === 'dark' ? '#e4e6eb' : '#050505'}
                  />
                </Pressable>
              </View>

              {/* Scrollable Actions List matching MenuDrawer */}
              <ScrollView
                className="flex-1 p-4"
                contentContainerClassName="pb-5"
                showsVerticalScrollIndicator={false}
              >
                <Text className="px-2 pb-2 text-[12.5px] font-bold text-[#65676b] dark:text-[#b0b3b8] uppercase tracking-wider">
                  {locale === 'bn' ? 'প্রোফাইল মেনু' : 'Profile Actions'}
                </Text>

                <View className="gap-1.5 mb-3.5">
                  {isOwner ? (
                    <>
                      {/* 1. Option: Edit Profile Info */}
                      <Pressable
                        onPress={() => {
                          closeManagementDrawer();
                          router.push('/settings/profile');
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-blue-600">
                            <AppIcon
                              android="edit"
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {locale === 'bn'
                              ? 'প্রোফাইল তথ্য সম্পাদনা'
                              : 'Edit Profile Info'}
                          </Text>
                        </View>
                      </Pressable>

                      {/* 2. Option: Profile Customize (Redeemed Cosmetics Equip / Unequip) */}
                      <Pressable
                        onPress={() => {
                          closeManagementDrawer();
                          setIsCustomizeModalOpen(true);
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-violet-600">
                            <AppIcon
                              android="auto_awesome"
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {locale === 'bn'
                              ? 'প্রোফাইল কাস্টমাইজ'
                              : 'Profile Customize'}
                          </Text>
                        </View>
                      </Pressable>

                      {/* 2. Option: Saved Posts & Duas */}
                      <Pressable
                        onPress={() => {
                          closeManagementDrawer();
                          setActiveTab('saved');
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-purple-600">
                            <AppIcon
                              android="bookmark"
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {locale === 'bn'
                              ? 'সংরক্ষিত পোস্ট ও বুকমার্ক'
                              : 'Saved Items & Bookmarks'}
                          </Text>
                        </View>
                      </Pressable>

                      {/* 3. Option: Account Settings & Privacy */}
                      <Pressable
                        onPress={() => {
                          closeManagementDrawer();
                          router.push('/settings');
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-gray-600">
                            <AppIcon
                              android="settings"
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {locale === 'bn'
                              ? 'অ্যাকাউন্ট ও সেটিংস'
                              : 'Account & Privacy Settings'}
                          </Text>
                        </View>
                      </Pressable>

                      {/* 4. Option: Share Profile Link (Placed last) */}
                      <Pressable
                        onPress={() => {
                          handleShareProfile();
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View
                            className={`h-9 w-9 items-center justify-center rounded-full shrink-0 ${
                              copiedLink ? 'bg-emerald-600' : 'bg-sky-500'
                            }`}
                          >
                            <AppIcon
                              android={copiedLink ? 'check' : 'share'}
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {copiedLink
                              ? locale === 'bn'
                                ? 'লিংক কপি করা হয়েছে!'
                                : 'Link Copied!'
                              : locale === 'bn'
                                ? 'প্রোফাইল লিংক শেয়ার'
                                : 'Share Profile'}
                          </Text>
                          {copiedLink ? (
                            <View className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 mr-1">
                              <Text className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                {locale === 'bn' ? 'কপি হয়েছে' : 'Copied'}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      {/* Visitor Options */}
                      {/* Option: Share Profile */}
                      <Pressable
                        onPress={() => {
                          handleShareProfile();
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View
                            className={`h-9 w-9 items-center justify-center rounded-full shrink-0 ${
                              copiedLink ? 'bg-emerald-600' : 'bg-sky-500'
                            }`}
                          >
                            <AppIcon
                              android={copiedLink ? 'check' : 'share'}
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {copiedLink
                              ? locale === 'bn'
                                ? 'লিংক কপি করা হয়েছে!'
                                : 'Link Copied!'
                              : locale === 'bn'
                                ? 'প্রোফাইল লিংক শেয়ার'
                                : 'Share Profile'}
                          </Text>
                          {copiedLink ? (
                            <View className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 mr-1">
                              <Text className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                {locale === 'bn' ? 'কপি হয়েছে' : 'Copied'}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </Pressable>

                      {/* Option: Send Message */}
                      <Pressable
                        onPress={() => {
                          closeManagementDrawer();
                          handleMessagePress();
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-sky-500">
                            <AppIcon
                              android="chat"
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {locale === 'bn' ? 'মেসেজ পাঠান' : 'Send Message'}
                          </Text>
                        </View>
                      </Pressable>

                      {/* Option: Unfriend (if currently friends) */}
                      {friendshipStatus === 'FRIENDS' && (
                        <Pressable
                          onPress={() => {
                            closeManagementDrawer();
                            setUnfriendConfirmVisible(true);
                          }}
                          className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                        >
                          <View className="flex-row items-center gap-3.5 flex-1">
                            <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-rose-600">
                              <AppIcon
                                android="close"
                                size={19}
                                weight="bold"
                                color="#ffffff"
                              />
                            </View>
                            <Text className="text-[15px] font-semibold text-rose-600 dark:text-rose-400 leading-snug flex-1">
                              {locale === 'bn'
                                ? 'বন্ধু তালিকা থেকে বাদ দিন'
                                : 'Remove Friend'}
                            </Text>
                          </View>
                        </Pressable>
                      )}

                      {/* Option: Report Profile */}
                      <Pressable
                        onPress={() => {
                          closeManagementDrawer();
                          router.push('/feedback');
                        }}
                        className="flex-row items-center justify-between rounded-xl px-3 py-2.5 active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]/60"
                      >
                        <View className="flex-row items-center gap-3.5 flex-1">
                          <View className="h-9 w-9 items-center justify-center rounded-full shrink-0 bg-amber-600">
                            <AppIcon
                              android="flag"
                              size={19}
                              weight="bold"
                              color="#ffffff"
                            />
                          </View>
                          <Text className="text-[15px] font-semibold text-[#1e2329] dark:text-[#e4e6eb] leading-snug flex-1">
                            {locale === 'bn'
                              ? 'প্রোফাইল রিপোর্ট করুন'
                              : 'Report Profile'}
                          </Text>
                        </View>
                      </Pressable>
                    </>
                  )}
                </View>
              </ScrollView>
            </Animated.View>
          </Animated.View>

          {/* Bottom System Navigation Bar Area: Solid matching background so sidebar stops at the app border */}
          {systemBottomBarHeight > 0 ? (
            <Pressable
              style={{
                height: systemBottomBarHeight,
                backgroundColor: theme === 'dark' ? '#242526' : '#ffffff',
              }}
              onPress={closeManagementDrawer}
              accessibilityLabel={locale === 'bn' ? 'বন্ধ করুন' : 'Close'}
            />
          ) : null}
        </View>
      </Modal>

      {/* Profile Customize Modal (Equip / Unequip Redeemed Assets) */}
      {isOwner ? (
        <ProfileCustomizeModal
          visible={isCustomizeModalOpen}
          onClose={() => setIsCustomizeModalOpen(false)}
        />
      ) : null}
    </View>
  );
}
