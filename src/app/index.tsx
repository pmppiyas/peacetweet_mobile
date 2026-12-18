import React, { memo, useCallback, useMemo } from 'react';
import {
  Text,
  View,
  Pressable,
  Platform,
  RefreshControl as RNRefreshControl,
} from 'react-native';
import {
  FlatList as GHFlatList,
  RefreshControl as GHRefreshControl,
} from 'react-native-gesture-handler';
import { router } from 'expo-router';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useFeed } from '@/providers/FeedProvider';
import { FeedItem } from '@/features/feed/types/feed.types';
import { AppIcon } from '@/components/ui/Icon';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { FeedPostCard } from '@/features/feed/components/FeedPostCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { BOTTOM_NAV_CLEARANCE } from '@/components/navigation/navMetrics';

const FeedSeparator = () => (
  <View className="w-full max-w-[720px] mx-auto h-2 bg-[#f0f2f5] dark:bg-[#18191a]" />
);

const HomeScreen = memo(function HomeScreen() {
  const {
    locale,
    openComposer,
    handleFeedScroll,
    isUserOnline,
    setTabSwipeLocked,
  } = useUi();
  const { user, isAuthenticated } = useAuth();
  const { items, isLoading, isRefreshing, error, refreshFeed } = useFeed();

  const firstName = user?.name?.trim()?.split(' ')?.[0] || '';
  const composerPrompt =
    locale === 'bn'
      ? firstName
        ? `${firstName}, কী ভাবছেন?`
        : 'কী ভাবছেন?'
      : firstName
        ? `${firstName}, what's on your mind?`
        : "What's on your mind?";

  const showSkeleton = isLoading && items.length === 0;
  const showError = Boolean(error && items.length === 0);
  const feedData = useMemo(
    () => (showSkeleton || showError ? [] : items),
    [showSkeleton, showError, items]
  );

  const keyExtractor = useCallback((item: FeedItem) => item.id, []);

  const renderPostItem = useCallback(
    ({ item }: { item: FeedItem }) => (
      <View
        nativeID={`feed-post-${item.id}`}
        collapsable={false}
        className="w-full max-w-[720px] mx-auto bg-white dark:bg-[#242526]"
      >
        <FeedPostCard post={item} />
      </View>
    ),
    []
  );

  const headerComponent = useMemo(
    () => (
      <View className="w-full max-w-[720px] mx-auto">
        {/* 1. Post Composer Card (Clean, borderless, relaxed) */}
        <View className="w-full bg-white dark:bg-[#242526] px-3 pt-3 pb-2.5">
          {!isAuthenticated ? (
            <View className="flex-row items-center justify-between gap-3 py-1">
              <View className="flex-row items-center gap-3 flex-1">
                <View className="h-10 w-10 items-center justify-center rounded-2xl bg-[#0866FF]">
                  <Text className="text-white font-black text-lg">P</Text>
                </View>
                <Text className="flex-1 text-[13.5px] leading-snug text-[#65676b] dark:text-[#b0b3b8]">
                  {locale === 'bn'
                    ? 'আপনার ভাবনা, দোয়া বা রক্তদানের অনুরোধ শেয়ার করতে সাইন ইন করুন।'
                    : 'Sign in to share reflections, Duas, or blood donation requests.'}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push('/login')}
                className="rounded-xl bg-[#0866FF] active:bg-[#0756d6] px-4 py-2"
              >
                <Text className="text-white text-[13px] font-bold">
                  {locale === 'bn' ? 'লগইন' : 'Log In'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {/* Top Row: User Avatar + Input Pill (perfect 40px proportional height) */}
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={() => router.push('/profile')}
                  className="active:opacity-80"
                >
                  <UserAvatar
                    avatarUrl={user?.avatarUrl || (user as any)?.avatar}
                    name={user?.name || 'User'}
                    frameCode={(user as any)?.activeAvatarFrame}
                    isOnline={isUserOnline(user?.id)}
                    size="md"
                    sizePx={43}
                  />
                </Pressable>

                <Pressable
                  onPress={() => openComposer({ mode: 'TEXT' })}
                  className="h-10 flex-1 rounded-full bg-[#f0f2f5] dark:bg-[#3a3b3c] px-4 justify-center active:opacity-80"
                >
                  <Text className="text-[14px] font-bold text-[#4b4f56] dark:text-[#d0d2d6]">
                    {composerPrompt}
                  </Text>
                </Pressable>
              </View>

              {/* 3-Column Bottom Action Buttons (No HR line, No vertical borders!) */}
              <View className="flex-row items-center justify-between gap-1 mt-2.5 pt-0.5">
                {/* 1. Photo/Video */}
                <Pressable
                  onPress={() =>
                    openComposer({ mode: 'TEXT', action: 'photo' })
                  }
                  className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-xl active:opacity-75"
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
                  onPress={() => openComposer({ mode: 'DUA' })}
                  className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-xl active:opacity-75"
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
                  onPress={() => openComposer({ mode: 'BLOOD_REQUEST' })}
                  className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-xl active:opacity-75"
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
            </>
          )}
        </View>

        {/* Soft Section Separator (Clean gap between Composer and Feed, zero harsh lines!) */}
        <View className="h-2 w-full bg-[#f0f2f5] dark:bg-[#18191a]" />

        {showSkeleton ? (
          <View className="w-full">
            {Array.from({ length: 3 }).map((_, i) => (
              <View
                key={i}
                className={`bg-white dark:bg-[#242526] border-b border-[#d9dde4] dark:border-[#393a3b] p-3 space-y-3 ${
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
                <View className="space-y-1.5">
                  <Skeleton className="h-4 w-5/6 rounded-md" />
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-3/4 rounded-md" />
                </View>
                <View className="pt-2 border-t border-[#e6e9ef] dark:border-[#393a3b] flex-row justify-around">
                  <Skeleton className="h-7 w-20 rounded-xl" />
                  <Skeleton className="h-7 w-20 rounded-xl" />
                  <Skeleton className="h-7 w-20 rounded-xl" />
                </View>
              </View>
            ))}
          </View>
        ) : showError ? (
          <View className="mx-2 mt-3 rounded-2xl bg-white dark:bg-[#242526] p-6 items-center gap-3 border border-[#d9dde4] dark:border-[#393a3b]">
            <Text className="text-xs text-rose-600 dark:text-rose-400 text-center">
              {error}
            </Text>
            <Pressable
              onPress={refreshFeed}
              className="rounded-lg bg-primary-500 px-4 py-2"
            >
              <Text className="text-xs font-bold text-white">
                {locale === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    ),
    [
      isAuthenticated,
      locale,
      user,
      isUserOnline,
      composerPrompt,
      openComposer,
      showSkeleton,
      showError,
      error,
      refreshFeed,
    ]
  );

  const RefreshControlComp =
    Platform.OS === 'web' ? RNRefreshControl : GHRefreshControl;

  return (
    <GHFlatList
      testID="feed-scroll-view"
      data={feedData}
      keyExtractor={keyExtractor}
      renderItem={renderPostItem}
      ListHeaderComponent={headerComponent}
      ItemSeparatorComponent={FeedSeparator}
      className="flex-1 bg-white dark:bg-[#18191a]"
      onScroll={handleFeedScroll}
      onScrollBeginDrag={() => setTabSwipeLocked(false)}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      initialNumToRender={4}
      maxToRenderPerBatch={3}
      windowSize={5}
      updateCellsBatchingPeriod={50}
      removeClippedSubviews={Platform.OS === 'android'}
      contentContainerStyle={{
        paddingTop: 60,
        paddingBottom: BOTTOM_NAV_CLEARANCE,
      }}
      refreshControl={
        <RefreshControlComp
          refreshing={isRefreshing}
          onRefresh={refreshFeed}
          tintColor="#0866FF"
          progressViewOffset={60}
        />
      }
    />
  );
});

export default HomeScreen;
