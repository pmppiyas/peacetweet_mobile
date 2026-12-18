import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Animated,
  View,
  Text,
  Pressable,
  ActivityIndicator,
  RefreshControl as RNRefreshControl,
  Platform,
} from 'react-native';
import {
  FlatList as GHFlatList,
  RefreshControl as GHRefreshControl,
} from 'react-native-gesture-handler';
import { router, useLocalSearchParams } from 'expo-router';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useFeed } from '@/providers/FeedProvider';
import { bookmarkApi } from '@/features/bookmark/api/bookmark.api';
import { subscribeToPostDeleted } from '@/features/feed/api/feed.api';
import { CACHE_KEYS, queryCache } from '@/lib/cache/queryCache';
import {
  SavedFeedItem,
  TimeSlot,
  TIME_SLOTS,
  getCurrentTimeSlot,
} from '@/types/saved.types';
import {
  TimeSlotBadge,
  TimeSlotPicker,
} from '@/features/bookmark/components/TimeSlotPicker';
import { TasbihModal } from '@/features/bookmark/components/TasbihWidget';
import { AppIcon } from '@/components/ui/Icon';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { AuthPromptCard } from '@/components/ui/AuthPromptCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { BOTTOM_NAV_CLEARANCE } from '@/components/navigation/navMetrics';

interface SavedContentCardProps {
  item: SavedFeedItem;
  onUpdateSlot: (
    id: string,
    type: 'DUA' | 'POST',
    slot: TimeSlot | null
  ) => void;
  onRemove: (id: string, type: 'DUA' | 'POST') => void;
  fallbackSlot?: TimeSlot | 'all';
}

function SavedContentCard({
  item,
  onUpdateSlot,
  onRemove,
  fallbackSlot,
}: SavedContentCardProps) {
  const { locale, theme } = useUi();
  const [isCopied, setIsCopied] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isTasbihOpen, setIsTasbihOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const dua = item.dua;
  const title =
    dua?.title ||
    (item.content && item.content.startsWith('🌙')
      ? item.content.replace(/^🌙\s*/, '')
      : undefined);
  const meaning =
    dua?.meaningBangla ||
    dua?.meaning ||
    (item.content && !item.content.startsWith('🌙') ? item.content : null);
  const arabicText = dua?.arabicText;
  const transliteration = dua?.transliteration;
  const itemType: 'DUA' | 'POST' = item.savedType === 'DUA' ? 'DUA' : 'POST';

  const handleCopy = () => {
    const parts: string[] = [];
    if (title) parts.push(`🌙 ${title}`);
    if (arabicText) parts.push(arabicText);
    if (transliteration) parts.push(`উচ্চারণ: ${transliteration}`);
    if (meaning) parts.push(`অর্থ: ${meaning}`);

    const text = parts.join('\n\n');
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard
    ) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <View className="w-full bg-white dark:bg-[#242526]">
      {/* 1. Header with Routine Slot & Action Buttons matching SavedContentCard.tsx */}
      <View className="flex-row items-center justify-between px-3 pt-2.5 pb-2 border-b border-[#e4e6eb]/80 dark:border-[#393a3b]/80 gap-2">
        <View className="flex-row items-center gap-2 flex-wrap flex-1">
          <TimeSlotBadge
            timeSlot={
              item.timeSlot ||
              item.viewer?.timeSlot ||
              (fallbackSlot && fallbackSlot !== 'all' ? fallbackSlot : null)
            }
            onPress={() => setIsPickerOpen(true)}
            size="md"
            fallbackLabel={
              locale === 'bn' ? 'নিত্যদিনের রুটিন' : 'Daily Routine'
            }
          />
        </View>

        {/* Action Buttons: Copy, Change Slot, Delete, Tasbih */}
        <View className="flex-row items-center gap-1">
          <Pressable
            onPress={handleCopy}
            className="p-1.5 rounded-xl active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]">
            <AppIcon
              android={isCopied ? 'check' : 'content_copy'}
              ios={isCopied ? 'checkmark' : 'doc.on.doc'}
              size={16}
              color={
                isCopied
                  ? '#059669'
                  : theme === 'dark'
                    ? '#b0b3b8'
                    : '#65676b'
              }
            />
          </Pressable>

          <Pressable
            onPress={() => setIsPickerOpen(true)}
            className="p-1.5 rounded-xl active:bg-[#e6e9ef] dark:active:bg-[#3a3b3c]">
            <AppIcon
              android="schedule"
              ios="clock"
              size={16}
              color={theme === 'dark' ? '#b0b3b8' : '#65676b'}
            />
          </Pressable>

          <Pressable
            onPress={() => setShowDeleteConfirm(true)}
            className="p-1.5 rounded-xl active:bg-rose-50 dark:active:bg-rose-950/40">
            <AppIcon
              android="delete"
              ios="trash"
              size={16}
              color="#f43f5e"
            />
          </Pressable>

          {/* Top-most Right: Tasbih with Icon Blue Badge */}
          <Pressable
            onPress={() => setIsTasbihOpen(true)}
            className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/80 ml-1">
            <Text className="text-xs">📿</Text>
            <Text className="text-xs font-bold text-blue-600 dark:text-blue-300">
              {locale === 'bn' ? 'তাসবীহ' : 'Tasbih'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* 2. Dua / Post Content Body */}
      <View className="px-3 pt-2.5 pb-3.5 gap-3.5">
        {title && (
          <Text className="text-[18px] font-bold text-[#050505] dark:text-[#e4e6eb] leading-7">
            🌙 {title}
          </Text>
        )}

        {/* Main Dua (Arabic Text) */}
        {arabicText && (
          <View className="gap-1">
            <Text className="text-[12px] font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">
              {locale === 'bn' ? 'মূল দোয়া:' : 'Main Dua:'}
            </Text>
            <Text className="text-[24px] text-right text-[#050505] dark:text-primary-200 leading-10">
              {arabicText}
            </Text>
          </View>
        )}

        {/* Transliteration (উচ্চারণ) */}
        {transliteration && (
          <View className="gap-1">
            <Text className="text-[12px] font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">
              Pronunciation:
            </Text>
            <Text className="text-[16px] font-medium text-[#050505] dark:text-[#e4e6eb] leading-[26px]">
              {transliteration}
            </Text>
          </View>
        )}

        {/* Meaning (অর্থ) */}
        {meaning && (
          <View className="gap-1">
            <Text className="text-[12px] font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">
              {dua ? 'Meaning:' : 'Post:'}
            </Text>
            <Text className="text-[16px] font-medium text-[#050505] dark:text-[#e4e6eb] leading-[26px]">
              {meaning}
            </Text>
          </View>
        )}

        {/* Fadilah or References */}
        {dua?.fadilah && (
          <Text className="text-[14.5px] text-[#65676b] dark:text-[#b0b3b8] pt-0.5 leading-6">
            <Text className="font-semibold text-[#050505] dark:text-[#e4e6eb]">
              Benefit:{' '}
            </Text>
            {dua.fadilah}
          </Text>
        )}

        {dua?.references && dua.references.length > 0 && (
          <View className="flex-row items-center gap-1.5 pt-0.5">
            <AppIcon
              android="menu_book"
              ios="book"
              size={14}
              color={theme === 'dark' ? '#b0b3b8' : '#65676b'}
            />
            <Text className="text-[11px] text-[#65676b] dark:text-[#b0b3b8]">
              {dua.references
                .map((r) => r.reference || r.source?.name)
                .join(', ')}
            </Text>
          </View>
        )}
      </View>

      {/* Routine Time Slot Picker Modal */}
      <TimeSlotPicker
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        selectedSlot={item.timeSlot || item.viewer?.timeSlot}
        onSelectSlot={(slot) => {
          onUpdateSlot(item.id, itemType, slot);
          setIsPickerOpen(false);
        }}
        onRemove={() => {
          setIsPickerOpen(false);
          setShowDeleteConfirm(true);
        }}
        itemTitle={title || meaning?.slice(0, 40) || undefined}
      />

      {/* Digital Tasbih Modal for this Dua */}
      <TasbihModal
        isOpen={isTasbihOpen}
        onClose={() => setIsTasbihOpen(false)}
        duaTitle={title}
        arabicText={arabicText || undefined}
        transliteration={transliteration || undefined}
      />

      {/* Reusable Delete / Remove from Saved Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={() => onRemove(item.id, itemType)}
        title={
          locale === 'bn'
            ? 'সংরক্ষণ তালিকা থেকে মুছবেন?'
            : 'Remove from Saved?'
        }
        subtitle={
          locale === 'bn'
            ? 'এটি আপনার সংরক্ষিত তালিকা থেকে সরানো হবে।'
            : 'This item will be removed from your saved list.'
        }
        description={
          locale === 'bn'
            ? 'আপনি কি নিশ্চিত যে এই দোয়া বা পোস্টটি সংরক্ষণ তালিকা থেকে বাদ দিতে চান?'
            : 'Are you sure you want to remove this item from your saved bookmarks?'
        }
        confirmText={locale === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Remove'}
      />
    </View>
  );
}

export default function SavedScreen() {
  const { locale, handleFeedScroll, topNavTranslateY, bottomNavTranslateY } =
    useUi();
  const [routineBarHeight, setRoutineBarHeight] = useState(52);
  const { isAuthenticated } = useAuth();
  const {
    items: feedItems,
    toggleSave,
    updatePostTimeSlot,
    refreshFeed,
  } = useFeed();
  const params = useLocalSearchParams<{ slot?: string }>();

  const currentRoutineSlot = getCurrentTimeSlot();
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | 'all'>(() => {
    const paramSlot = params?.slot as TimeSlot | 'all' | undefined;
    return paramSlot || currentRoutineSlot;
  });

  useEffect(() => {
    if (params?.slot) {
      setSelectedSlot(params.slot as TimeSlot | 'all');
    }
  }, [params?.slot]);

  const [allSavedItems, setAllSavedItemsState] = useState<SavedFeedItem[]>(
    () => queryCache.get<SavedFeedItem[]>(CACHE_KEYS.SAVED_ITEMS) || []
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !queryCache.has(CACHE_KEYS.SAVED_ITEMS)
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isGlobalTasbihOpen, setIsGlobalTasbihOpen] = useState(false);

  const setAllSavedItems = useCallback(
    (
      updater:
        | SavedFeedItem[]
        | ((prev: SavedFeedItem[]) => SavedFeedItem[])
    ) => {
      setAllSavedItemsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        queryCache.set(CACHE_KEYS.SAVED_ITEMS, next);
        return next;
      });
    },
    []
  );

  const fetchSaved = useCallback(
    async (silent = false) => {
      if (!isAuthenticated) {
        setAllSavedItemsState([]);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (!silent && !queryCache.has(CACHE_KEYS.SAVED_ITEMS)) {
        setIsLoading(true);
      }
      try {
        const res = await bookmarkApi.getSavedItems({
          timeSlot: 'all',
          type: 'ALL',
          limit: 50,
        });
        const list = ((res as any)?.data ?? res) as SavedFeedItem[];
        if (Array.isArray(list)) {
          setAllSavedItems(list);
        }
      } catch {
        // Fallback to feed items marked as saved if needed
        const fallbackFromFeed = feedItems
          .filter((i) => i.viewer?.hasSaved)
          .map((i) => ({
            ...i,
            savedType: 'POST' as const,
            timeSlot: i.viewer?.timeSlot || null,
          }));
        setAllSavedItems(fallbackFromFeed);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthenticated, feedItems, setAllSavedItems]
  );

  useEffect(() => {
    fetchSaved(queryCache.has(CACHE_KEYS.SAVED_ITEMS));
  }, [fetchSaved]);

  useEffect(() => {
    return subscribeToPostDeleted((postId) => {
      setAllSavedItems((prev) => prev.filter((item) => item.id !== postId));
    });
  }, [setAllSavedItems]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([fetchSaved(true), refreshFeed()]);
  };

  const handleUpdateSlot = async (
    id: string,
    type: 'DUA' | 'POST',
    slot: TimeSlot | null
  ) => {
    setAllSavedItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              timeSlot: slot,
              viewer: {
                ...item.viewer,
                hasSaved: true,
                timeSlot: slot,
              },
            }
          : item
      )
    );

    if (type === 'POST') {
      await updatePostTimeSlot(id, slot);
    } else {
      try {
        await bookmarkApi.updateTimeSlot({ id, type: 'DUA', timeSlot: slot });
      } catch {}
    }
    await fetchSaved(true);
  };

  const handleRemove = async (id: string, type: 'DUA' | 'POST') => {
    setAllSavedItems((prev) => prev.filter((item) => item.id !== id));
    try {
      if (type === 'DUA') {
        await bookmarkApi.unsaveDua(id);
      } else {
        await toggleSave(id, true);
      }
    } catch {
      await fetchSaved(true);
    }
  };

  const mobileTabs = [
    {
      id: 'all' as const,
      icon: '📌',
      label: locale === 'bn' ? 'সকল' : 'All',
    },
    ...TIME_SLOTS.map((slot) => ({
      id: slot.id,
      icon: slot.icon,
      label: locale === 'bn' ? slot.labelBn : slot.labelEn,
    })),
  ];

  const isRoutineSlot = selectedSlot !== 'all';
  const slotFilteredItems = isRoutineSlot
    ? allSavedItems.filter(
        (item) => (item.timeSlot || item.viewer?.timeSlot) === selectedSlot
      )
    : allSavedItems;

  const isSlotEmpty =
    isRoutineSlot && !isLoading && slotFilteredItems.length === 0;
  const shouldFallbackToAll = isSlotEmpty && allSavedItems.length > 0;
  const displayedItems = shouldFallbackToAll
    ? allSavedItems
    : slotFilteredItems;

  const stickySubHeaderTranslateY = topNavTranslateY.interpolate({
    inputRange: [-60, 0],
    outputRange: [-60, 0],
    extrapolate: 'clamp',
  });

  const floatingTasbihTranslateY = bottomNavTranslateY.interpolate({
    inputRange: [0, 76],
    outputRange: [0, 52],
    extrapolate: 'clamp',
  });

  return (
    <View className="flex-1 bg-white dark:bg-[#18191a] relative">
      {/* Sticky Routine Tab Switcher synced with Navbar slide */}
      <Animated.View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - routineBarHeight) > 1) {
            setRoutineBarHeight(h);
          }
        }}
        style={{
          position: 'absolute',
          top: 60,
          left: 0,
          right: 0,
          zIndex: 30,
          transform: [{ translateY: stickySubHeaderTranslateY }],
        }}
        className="w-full bg-white dark:bg-[#18191a] border-b border-[#e4e6eb] dark:border-[#242526] px-3 py-2">
        <View className="w-full max-w-[768px] mx-auto">
          <View className="w-full flex-row rounded-xl bg-[#f0f2f5] dark:bg-[#242526] p-1">
            {mobileTabs.map((tab) => {
              const isActive = selectedSlot === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setSelectedSlot(tab.id)}
                  accessibilityLabel={tab.label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  style={{ flex: 1, minWidth: 0 }}
                  className={`py-2 items-center justify-center rounded-lg ${
                    isActive
                      ? 'bg-[#0866FF]'
                      : 'active:bg-white/60 dark:active:bg-[#3a3b3c]'
                  }`}>
                  <Text className="text-[22px] leading-tight select-none">{tab.icon}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Animated.View>

      <GHFlatList
        className="flex-1"
        data={isAuthenticated && !isLoading ? displayedItems : []}
        keyExtractor={(item: SavedFeedItem) => item.savedId || item.id}
        renderItem={({ item }: { item: SavedFeedItem }) => (
          <View className="w-full max-w-[768px] mx-auto bg-white dark:bg-[#242526] border-x-0">
            <SavedContentCard
              item={item}
              onUpdateSlot={handleUpdateSlot}
              onRemove={handleRemove}
              fallbackSlot={selectedSlot}
            />
          </View>
        )}
        ItemSeparatorComponent={() => (
          <View className="w-full max-w-[768px] mx-auto h-2 bg-[#e6e9ef] dark:bg-[#18191a] border-y border-[#e4e6eb] dark:border-[#393a3b]" />
        )}
        ListHeaderComponent={
          <View className="w-full max-w-[768px] mx-auto mt-2.5 gap-2.5">
            {!isAuthenticated ? (
              <AuthPromptCard
                icon="bookmark"
                iconBgColor="bg-amber-50 dark:bg-amber-950/60"
                iconColor="#d97706"
                titleBn="সংরক্ষিত দোয়া ও পোস্ট দেখতে লগইন করুন"
                titleEn="Sign in to view Saved Duas & Posts"
                descriptionBn="আপনার পছন্দের দোয়া ও পোস্টগুলো সকাল-সন্ধ্যার রুটিন অনুযায়ী সেভ করে রাখতে লগইন করুন।"
                descriptionEn="Log in to save your favorite Duas and posts organized by daily prayer routines."
                className="mt-0.5 mx-3"
              />
            ) : (
              <>
                {shouldFallbackToAll && (
                  <View className="w-full bg-amber-50/90 dark:bg-amber-950/40 border-y border-amber-200/80 dark:border-amber-900/60 p-3 flex-row items-center gap-2.5">
                    <Text className="text-base">✨</Text>
                    <Text className="flex-1 text-xs font-medium text-amber-900 dark:text-amber-200 leading-snug">
                      {locale === 'bn'
                        ? `${TIME_SLOTS.find((s) => s.id === selectedSlot)?.labelBn || 'এই'} রুটিন সময়ে কোনো সংরক্ষিত পোস্ট নেই — আপনার সকল সংরক্ষিত তালিকা দেখানো হচ্ছে।`
                        : `No saved items found for ${TIME_SLOTS.find((s) => s.id === selectedSlot)?.labelEn || 'this'} routine slot — showing all saved items.`}
                    </Text>
                  </View>
                )}

                {isLoading ? (
                  <View className="space-y-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <View
                        key={i}
                        className="rounded-2xl border border-[#e4e6eb] dark:border-[#393a3b] bg-white dark:bg-[#242526] p-3.5 space-y-3">
                        <View className="flex-row items-center justify-between">
                          <View className="flex-row items-center gap-2 flex-1">
                            <Skeleton className="h-9 w-9 rounded-full" />
                            <View className="gap-1.5 flex-1">
                              <Skeleton className="h-3.5 w-32 rounded-md" />
                              <Skeleton className="h-3 w-20 rounded-md" />
                            </View>
                          </View>
                          <Skeleton className="h-6 w-16 rounded-full" />
                        </View>
                        <View className="space-y-1.5 py-1">
                          <Skeleton className="h-4 w-4/5 rounded-md" />
                          <Skeleton className="h-3.5 w-full rounded-md" />
                          <Skeleton className="h-3.5 w-2/3 rounded-md" />
                        </View>
                        <View className="pt-2 border-t border-[#e6e9ef] dark:border-[#393a3b] flex-row items-center justify-between">
                          <Skeleton className="h-7 w-20 rounded-xl" />
                          <Skeleton className="h-7 w-24 rounded-xl" />
                        </View>
                      </View>
                    ))}
                  </View>
                ) : displayedItems.length === 0 ? (
                  <EmptyState
                    iconAndroid="bookmark"
                    iconIos="bookmark"
                    title={
                      selectedSlot !== 'all'
                        ? locale === 'bn'
                          ? `${TIME_SLOTS.find((s) => s.id === selectedSlot)?.labelBn || ''}র কোনো সংরক্ষিত আইটেম নেই`
                          : `No saved items for ${selectedSlot}`
                        : locale === 'bn'
                          ? 'এখনো কোনো আইটেম সংরক্ষণ করা হয়নি'
                          : 'No saved items yet'
                    }
                    description={
                      selectedSlot !== 'all'
                        ? locale === 'bn'
                          ? 'দোয়া বা পোস্ট সেভ করার সময় এই রুটিনটি নির্বাচন করলে তা এখানে সহজে পড়তে পারবেন।'
                          : 'Save Duas or Posts with this routine slot to organize and read them here.'
                        : locale === 'bn'
                          ? 'ফিড বা দোয়ার পাতা থেকে আপনার পছন্দের দোয়া ও পোস্টগুলো সেভ করে রাখুন।'
                          : 'Save your favorite duas and posts from the feed or dua library to review later.'
                    }
                  />
                ) : null}
              </>
            )}
          </View>
        }
        initialNumToRender={5}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: 60 + routineBarHeight,
          paddingBottom: BOTTOM_NAV_CLEARANCE,
        }}
        refreshControl={
          Platform.OS === 'web' ? (
            <RNRefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor="#0866FF"
              progressViewOffset={60 + routineBarHeight}
            />
          ) : (
            <GHRefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor="#0866FF"
              progressViewOffset={60 + routineBarHeight}
            />
          )
        }
      />

      {/* Floating Tasbih Button matching SavedLayout.tsx */}
      <Animated.View
        style={{
          position: 'absolute',
          bottom: 72,
          right: 16,
          zIndex: 40,
          transform: [{ translateY: floatingTasbihTranslateY }],
        }}>
        <Pressable
          onPress={() => setIsGlobalTasbihOpen(true)}
          className="flex-row items-center gap-2 rounded-full bg-primary-600 px-4 py-2.5 shadow-xl active:opacity-90">
          <Text className="text-base">📿</Text>
          <Text className="text-xs font-bold text-white">
            {locale === 'bn' ? 'তাসবীহ' : 'Tasbih'}
          </Text>
        </Pressable>
      </Animated.View>

      {/* Global Digital Tasbih Modal */}
      <TasbihModal
        isOpen={isGlobalTasbihOpen}
        onClose={() => setIsGlobalTasbihOpen(false)}
      />
    </View>
  );
}
