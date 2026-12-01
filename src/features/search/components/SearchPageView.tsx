import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { AppIcon, AndroidSymbol } from '@/components/ui/Icon';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { CACHE_KEYS, queryCache } from '@/lib/cache/queryCache';
import { friendsApi } from '@/features/friends/api/friends.api';
import { FriendItem, FriendRequestItem } from '@/features/friends/types/friends.types';
import {
  GlobalSearchResult,
  SearchDuaItem,
  SearchFriendshipStatus,
  SearchGroupItem,
  SearchHistoryItem,
  SearchScope,
  SearchUserItem,
} from '../types/search.types';
import {
  searchApi,
  getLocalSearchHistory,
  subscribeToSearchHistory,
} from '../api/search.api';
import { FeedPostCard } from '@/features/feed/components/FeedPostCard';
import { subscribeToPostDeleted } from '@/features/feed/api/feed.api';
import { SearchSkeleton } from './SearchSkeleton';
import { Skeleton } from '@/components/ui/Skeleton';

const TABS: {
  id: SearchScope;
  labelEn: string;
  labelBn: string;
  icon: AndroidSymbol;
}[] = [
  { id: 'ALL', labelEn: 'All', labelBn: 'সব', icon: 'search' },
  { id: 'USERS', labelEn: 'People', labelBn: 'মানুষ', icon: 'person' },
  { id: 'DUAS', labelEn: 'Duas', labelBn: 'দোয়া', icon: 'menu_book' },
  { id: 'GROUPS', labelEn: 'Groups', labelBn: 'গ্রুপ', icon: 'groups' },
  { id: 'POSTS', labelEn: 'Posts', labelBn: 'পোস্ট', icon: 'article' },
];

const SESSION_SEARCH_CACHE = new Map<string, GlobalSearchResult>();
const MAX_SEARCH_CACHE_ENTRIES = 40;

function makeSearchCacheKey(query: string, tab: SearchScope): string {
  return `${query.normalize('NFC').trim().toLowerCase()}::${tab}`;
}

function setSessionSearchCache(key: string, value: GlobalSearchResult): void {
  if (SESSION_SEARCH_CACHE.has(key)) {
    SESSION_SEARCH_CACHE.delete(key);
  } else if (SESSION_SEARCH_CACHE.size >= MAX_SEARCH_CACHE_ENTRIES) {
    const oldestKey = SESSION_SEARCH_CACHE.keys().next().value;
    if (oldestKey) SESSION_SEARCH_CACHE.delete(oldestKey);
  }
  SESSION_SEARCH_CACHE.set(key, value);
}

export function SearchPageView() {
  const { locale, theme, chatSearchQuery, setChatSearchQuery, setSearchOpen } =
    useUi();
  const { isAuthenticated, user: currentUser } = useAuth();
  const isDark = theme === 'dark';

  const [friendIdsMap, setFriendIdsMap] = useState<Record<string, boolean>>(() => {
    const cached = queryCache.get<FriendItem[]>('friends:all') || [];
    const next: Record<string, boolean> = {};
    for (const item of cached) {
      const fid = item.friendId || item.user?.id;
      if (fid) next[fid] = true;
    }
    return next;
  });
  const [sentRequestIds, setSentRequestIds] = useState<Record<string, boolean>>({});
  const [receivedRequestMap, setReceivedRequestMap] = useState<Record<string, string>>(() => {
    const cached = queryCache.get<FriendRequestItem[]>('friends:requests') || [];
    const next: Record<string, string> = {};
    for (const req of cached) {
      if (req.sender?.id && req.id) {
        next[req.sender.id] = req.id;
      }
    }
    return next;
  });
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setFriendIdsMap({});
      setSentRequestIds({});
      setReceivedRequestMap({});
      return;
    }

    let active = true;
    Promise.all([
      friendsApi.getFriends({ limit: 100 }).catch(() => ({ items: [] as FriendItem[] })),
      friendsApi.getSentFriendRequests({ limit: 100 }).catch(() => ({ items: [] as FriendRequestItem[] })),
      friendsApi.getReceivedFriendRequests({ limit: 100 }).catch(() => ({ items: [] as FriendRequestItem[] })),
    ]).then(([friendsRes, sentRes, receivedRes]) => {
      if (!active) return;

      const nextFriends: Record<string, boolean> = {};
      for (const item of friendsRes.items || []) {
        const fid = item.friendId || item.user?.id;
        if (fid) nextFriends[fid] = true;
      }
      setFriendIdsMap(nextFriends);

      const nextSent: Record<string, boolean> = {};
      for (const req of sentRes.items || []) {
        if (req.receiver?.id) {
          nextSent[req.receiver.id] = true;
        }
      }
      setSentRequestIds(nextSent);

      const nextReceived: Record<string, string> = {};
      for (const req of receivedRes.items || []) {
        if (req.sender?.id && req.id) {
          nextReceived[req.sender.id] = req.id;
        }
      }
      setReceivedRequestMap(nextReceived);
    });

    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const [activeTab, setActiveTab] = useState<SearchScope>('ALL');
  const [history, setHistoryState] = useState<SearchHistoryItem[]>(() => {
    const cached = queryCache.get<SearchHistoryItem[]>(
      CACHE_KEYS.SEARCH_HISTORY
    );
    if (cached && cached.length > 0) return cached;
    return getLocalSearchHistory();
  });
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(() => {
    const cached = queryCache.get<SearchHistoryItem[]>(
      CACHE_KEYS.SEARCH_HISTORY
    );
    if (cached && cached.length > 0) return false;
    const local = getLocalSearchHistory();
    if (local.length > 0) return false;
    return isAuthenticated;
  });
  const [resultsMap, setResultsMap] = useState<Record<string, GlobalSearchResult>>(
    () => Object.fromEntries(SESSION_SEARCH_CACHE)
  );
  const [errorByKey, setErrorByKey] = useState<Record<string, string>>({});
  const lastSearchedQueryRef = useRef<string>('');
  const prevAuthUserIdRef = useRef<string | undefined>(currentUser?.id);

  useEffect(() => {
    if (prevAuthUserIdRef.current !== currentUser?.id) {
      prevAuthUserIdRef.current = currentUser?.id;
      SESSION_SEARCH_CACHE.clear();
      setResultsMap({});
      setErrorByKey({});
    }
  }, [currentUser?.id]);

  const setHistory = useCallback(
    (
      updater:
        | SearchHistoryItem[]
        | ((prev: SearchHistoryItem[]) => SearchHistoryItem[])
    ) => {
      setHistoryState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        queryCache.set(CACHE_KEYS.SEARCH_HISTORY, next);
        return next;
      });
    },
    []
  );

  // Real-time synchronization across all components & storage
  useEffect(() => {
    const unsubscribe = subscribeToSearchHistory((updatedList) => {
      setHistoryState(updatedList);
      setIsHistoryLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    return subscribeToPostDeleted((postId) => {
      SESSION_SEARCH_CACHE.forEach((res, key) => {
        if (res.posts?.some((p) => p.id === postId)) {
          SESSION_SEARCH_CACHE.set(key, {
            ...res,
            posts: res.posts.filter((p) => p.id !== postId),
          });
        }
      });
      setResultsMap((prev) => {
        let changed = false;
        const next: Record<string, GlobalSearchResult> = {};
        for (const [key, res] of Object.entries(prev)) {
          if (res.posts?.some((p) => p.id === postId)) {
            changed = true;
            next[key] = {
              ...res,
              posts: res.posts.filter((p) => p.id !== postId),
            };
          } else {
            next[key] = res;
          }
        }
        return changed ? next : prev;
      });
    });
  }, []);

  // Load recent search history from API if authenticated
  useEffect(() => {
    let active = true;
    searchApi
      .getSearchHistory(15, isAuthenticated)
      .then((list) => {
        if (active && Array.isArray(list)) {
          setHistory(list);
        }
      })
      .finally(() => {
        if (active) {
          setIsHistoryLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated, setHistory]);

  // Support pressing Escape to dismiss search on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setSearchOpen]);

  // Debounced live global search when query changes
  const trimmedQuery = chatSearchQuery.trim();

  const executeSearch = useCallback(
    async (q: string, tab: SearchScope) => {
      const clean = q.trim();
      if (!clean) return;

      const key = makeSearchCacheKey(clean, tab);
      setErrorByKey((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });

      try {
        const res = await searchApi.searchGlobal({
          q: clean,
          type: tab,
          limit: 25,
        });
        setSessionSearchCache(key, res);
        setResultsMap((prev) => ({ ...prev, [key]: res }));
      } catch {
        const msg =
          locale === 'bn'
            ? 'সার্চ করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করুন।'
            : 'Search request failed. Please check your connection.';
        setErrorByKey((prev) => ({ ...prev, [key]: msg }));
      }
    },
    [locale]
  );

  useEffect(() => {
    if (!trimmedQuery) {
      lastSearchedQueryRef.current = '';
      return;
    }

    const normQuery = trimmedQuery.normalize('NFC').toLowerCase();
    const exactKey = makeSearchCacheKey(trimmedQuery, activeTab);
    const allKey = makeSearchCacheKey(trimmedQuery, 'ALL');

    if (SESSION_SEARCH_CACHE.has(exactKey) || SESSION_SEARCH_CACHE.has(allKey)) {
      lastSearchedQueryRef.current = normQuery;
      return;
    }

    const isSameQueryTabSwitch = lastSearchedQueryRef.current === normQuery;
    const delayMs = isSameQueryTabSwitch ? 0 : 240;

    const timer = setTimeout(() => {
      lastSearchedQueryRef.current = normQuery;
      executeSearch(trimmedQuery, activeTab);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [trimmedQuery, activeTab, executeSearch]);

  const recordHistoryItem = useCallback(
    async (input: {
      query: string;
      entityType?: 'KEYWORD' | 'USER' | 'DUA' | 'GROUP';
      entityId?: string | null;
      entityName?: string | null;
      entityAvatar?: string | null;
      entitySubtext?: string | null;
    }) => {
      const clean = input.query.trim();
      if (!clean) return;

      try {
        await searchApi.addSearchHistory({ ...input, query: clean });
      } catch {}
    },
    []
  );

  const handleDeleteHistoryItem = async (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    await searchApi.deleteSearchHistoryItem(id);
  };

  const handleClearAllHistory = async () => {
    setHistory([]);
    await searchApi.clearSearchHistory();
  };

  const handleSelectHistoryItem = (item: SearchHistoryItem) => {
    recordHistoryItem({
      query: item.query,
      entityType: item.entityType || 'KEYWORD',
      entityId: item.entityId,
      entityName: item.entityName,
      entityAvatar: item.entityAvatar,
      entitySubtext: item.entitySubtext,
    });

    if (item.entityType === 'USER' && item.entityId) {
      const cleanUsername = (item.entitySubtext || '').replace(/^@/, '').trim();
      setSearchOpen(false);
      setChatSearchQuery('');
      if (currentUser?.id && item.entityId === currentUser.id) {
        router.push('/profile');
      } else if (cleanUsername) {
        router.push(`/${cleanUsername}` as any);
      } else {
        router.push({
          pathname: '/messages',
          params: {
            userId: item.entityId,
            username: cleanUsername,
          },
        });
      }
      return;
    }

    if (item.entityType === 'DUA') {
      setSearchOpen(false);
      setChatSearchQuery('');
      router.push('/saved');
      return;
    }

    if (item.entityType === 'GROUP') {
      setSearchOpen(false);
      setChatSearchQuery('');
      router.push((item.entityId ? `/group/${item.entityId}` : '/groups') as any);
      return;
    }

    setChatSearchQuery(item.query);
  };

  const getUserRelation = (u: SearchUserItem): SearchFriendshipStatus => {
    if ((currentUser?.id && u.id === currentUser.id) || u.friendshipStatus === 'SELF') {
      return 'SELF';
    }
    if (friendIdsMap[u.id] || u.friendshipStatus === 'FRIENDS') {
      return 'FRIENDS';
    }
    if (sentRequestIds[u.id] || u.friendshipStatus === 'REQUEST_SENT') {
      return 'REQUEST_SENT';
    }
    if (receivedRequestMap[u.id] || u.friendshipStatus === 'REQUEST_RECEIVED') {
      return 'REQUEST_RECEIVED';
    }
    return 'NONE';
  };

  const handleOpenUserProfile = (user: SearchUserItem) => {
    recordHistoryItem({
      query: user.name,
      entityType: 'USER',
      entityId: user.id,
      entityName: user.name,
      entityAvatar: user.avatarUrl,
      entitySubtext: `@${user.username}`,
    });
    setSearchOpen(false);
    setChatSearchQuery('');
    router.push((currentUser?.id === user.id ? '/profile' : `/${user.username}`) as any);
  };

  const handleMessageUser = (user: SearchUserItem) => {
    if (!isAuthenticated) {
      setSearchOpen(false);
      router.push('/login');
      return;
    }
    recordHistoryItem({
      query: user.name,
      entityType: 'USER',
      entityId: user.id,
      entityName: user.name,
      entityAvatar: user.avatarUrl,
      entitySubtext: `@${user.username}`,
    });
    setSearchOpen(false);
    setChatSearchQuery('');
    router.push({
      pathname: '/messages',
      params: { userId: user.id, username: user.username },
    });
  };

  const handleAddFriend = async (targetUser: SearchUserItem) => {
    if (!isAuthenticated) {
      setSearchOpen(false);
      router.push('/login');
      return;
    }
    setActionLoadingId(targetUser.id);
    try {
      await friendsApi.sendFriendRequest(targetUser.id);
      setSentRequestIds((prev) => ({ ...prev, [targetUser.id]: true }));
      queryCache.invalidate('friends:suggestions');
    } catch (err: any) {
      const errMsg = String(err?.response?.data?.message || err?.message || '').toLowerCase();
      if (errMsg.includes('already friends')) {
        setFriendIdsMap((prev) => ({ ...prev, [targetUser.id]: true }));
      } else if (errMsg.includes('already pending')) {
        setSentRequestIds((prev) => ({ ...prev, [targetUser.id]: true }));
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleAcceptRequest = async (targetUser: SearchUserItem) => {
    if (!isAuthenticated) {
      setSearchOpen(false);
      router.push('/login');
      return;
    }
    const reqId = receivedRequestMap[targetUser.id] || targetUser.friendshipRequestId || targetUser.id;
    setActionLoadingId(targetUser.id);
    try {
      await friendsApi.acceptFriendRequest(reqId);
      setFriendIdsMap((prev) => ({ ...prev, [targetUser.id]: true }));
      setReceivedRequestMap((prev) => {
        const next = { ...prev };
        delete next[targetUser.id];
        return next;
      });
      queryCache.invalidate('friends:all');
      queryCache.invalidate('friends:requests');
    } catch {}
    finally {
      setActionLoadingId(null);
    }
  };

  const handleSelectDua = (dua: SearchDuaItem) => {
    recordHistoryItem({
      query: dua.title,
      entityType: 'DUA',
      entityId: dua.id,
      entityName: dua.title,
      entitySubtext: dua.category?.name || 'Dua',
    });
    setSearchOpen(false);
    setChatSearchQuery('');
    router.push('/saved');
  };

  const handleSelectGroup = (group: SearchGroupItem) => {
    const targetKey = group.slug || group.id;
    recordHistoryItem({
      query: group.name,
      entityType: 'GROUP',
      entityId: targetKey,
      entityName: group.name,
      entityAvatar: group.avatarUrl,
      entitySubtext: `${group._count?.members || 0} members`,
    });
    setSearchOpen(false);
    setChatSearchQuery('');
    router.push(`/group/${targetKey}` as any);
  };

  const activeExactKey = trimmedQuery
    ? makeSearchCacheKey(trimmedQuery, activeTab)
    : '';
  const activeAllKey = trimmedQuery
    ? makeSearchCacheKey(trimmedQuery, 'ALL')
    : '';
  const results: GlobalSearchResult | null = trimmedQuery
    ? resultsMap[activeExactKey] || resultsMap[activeAllKey] || null
    : null;
  const activeError: string | null = trimmedQuery
    ? errorByKey[activeExactKey] || null
    : null;
  const activeTabCount = !results
    ? 0
    : activeTab === 'USERS'
      ? results.users.length
      : activeTab === 'DUAS'
        ? results.duas.length
        : activeTab === 'GROUPS'
          ? results.groups.length
          : activeTab === 'POSTS'
            ? results.posts.length
            : results.users.length +
              results.duas.length +
              results.groups.length +
              results.posts.length;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      className="flex-1 bg-white dark:bg-[#242526] no-scrollbar scrollbar-none"
      contentContainerClassName="py-2.5 px-1.5 sm:px-4 pb-6"
    >
      <View className="w-full max-w-[720px] mx-auto gap-3.5">
        {/* Category Filter Tabs (Shown when typing or exploring) */}
        {trimmedQuery.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            className="w-full bg-[#e6e9ef] dark:bg-[#3a3b3c] rounded-xl p-1 no-scrollbar scrollbar-none select-none"
            contentContainerClassName="flex-row items-center gap-1.5"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  className={`flex-row items-center gap-1.5 px-3.5 py-2 rounded-lg select-none ${
                    isActive
                      ? 'bg-[#0866FF]'
                      : 'bg-transparent hover:bg-white/60 dark:hover:bg-[#242526]'
                  }`}
                >
                  <AppIcon
                    android={tab.icon}
                    size={15}
                    color={
                      isActive ? '#ffffff' : isDark ? '#b0b3b8' : '#65676b'
                    }
                  />
                  <Text
                    selectable={false}
                    className={`text-xs font-bold select-none ${
                      isActive
                        ? 'text-white'
                        : 'text-[#65676b] dark:text-[#b0b3b8]'
                    }`}
                  >
                    {locale === 'bn' ? tab.labelBn : tab.labelEn}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* STATE 1: Empty Query -> Dedicated Full-Page Recent Searches */}
        {trimmedQuery.length === 0 ? (
          <View className="w-full select-none">
            {isHistoryLoading ? (
              <View className="gap-2.5 py-3 px-1 select-none">
                {[1, 2, 3].map((i) => (
                  <View
                    key={i}
                    className="flex-row items-center gap-3 py-1.5 select-none"
                  >
                    <View className="h-9 w-9 rounded-full bg-[#e4e6eb] dark:bg-[#3a3b3c]" />
                    <View className="flex-1 gap-1.5">
                      <View className="h-3.5 w-1/2 rounded bg-[#e4e6eb] dark:bg-[#3a3b3c]" />
                      <View className="h-2.5 w-1/3 rounded bg-[#e4e6eb] dark:bg-[#3a3b3c]" />
                    </View>
                  </View>
                ))}
              </View>
            ) : history.length === 0 ? (
              <EmptyState
                iconAndroid="schedule"
                iconIos="clock"
                title={
                  locale === 'bn'
                    ? 'সাম্প্রতিক কোনো অনুসন্ধান নেই'
                    : 'No recent searches'
                }
                description={
                  locale === 'bn'
                    ? 'মানুষ, দোয়া, গ্রুপ বা পোস্ট খুঁজলে সেগুলো এখানে দেখতে পাবেন।'
                    : 'Search for people, duas, or groups to see them here.'
                }
                className="py-14 select-none"
              />
            ) : (
              <View className="divide-y divide-[#e4e6eb]/60 dark:divide-[#393a3b]/60 select-none">
                {history.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => handleSelectHistoryItem(item)}
                    className="flex-row items-center justify-between gap-3 py-2.5 px-2 rounded-xl hover:bg-[#e6e9ef] active:bg-[#e4e6eb] dark:hover:bg-[#3a3b3c] dark:active:bg-[#4e4f50] select-none"
                  >
                    <View className="flex-row items-center gap-3 min-w-0 flex-1 select-none">
                      {item.entityType === 'USER' ? (
                        <UserAvatar
                          avatarUrl={item.entityAvatar}
                          name={item.entityName || item.query}
                          size="md"
                        />
                      ) : item.entityType === 'DUA' ? (
                        <View className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/50 select-none">
                          <AppIcon
                            android="menu_book"
                            size={18}
                            color="#059669"
                          />
                        </View>
                      ) : item.entityType === 'GROUP' ? (
                        <View className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950/50 select-none">
                          <AppIcon android="groups" size={18} color="#2563eb" />
                        </View>
                      ) : (
                        <View className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e6e9ef] dark:bg-[#3a3b3c] select-none">
                          <AppIcon
                            android="schedule"
                            ios="clock"
                            size={18}
                            color={isDark ? '#b0b3b8' : '#65676b'}
                          />
                        </View>
                      )}

                      <View className="min-w-0 flex-1 select-none">
                        <Text
                          selectable={false}
                          numberOfLines={1}
                          className="text-sm font-semibold text-[#050505] dark:text-[#e4e6eb] select-none"
                        >
                          {item.entityName || item.query}
                        </Text>
                        {item.entitySubtext ? (
                          <Text
                            selectable={false}
                            numberOfLines={1}
                            className="text-xs text-[#65676b] dark:text-[#b0b3b8] select-none"
                          >
                            {item.entitySubtext}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleDeleteHistoryItem(item.id);
                      }}
                      hitSlop={8}
                      className="h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-[#e4e6eb] dark:hover:bg-[#4e4f50] active:scale-95 select-none"
                    >
                      <AppIcon
                        android="close"
                        ios="xmark"
                        size={14}
                        color={isDark ? '#b0b3b8' : '#65676b'}
                      />
                    </Pressable>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        ) : (
          /* STATE 2: User is typing -> Full Page Categorized Search Results */
          <View className="gap-3.5 select-none">
            {!results && !activeError ? (
              /* Loading Skeleton Cards */
              <SearchSkeleton tab={activeTab} />
            ) : !results && activeError ? (
              /* Error State with Retry */
              <View className="rounded-xl bg-white dark:bg-[#242526] p-6 border border-[#e4e6eb] dark:border-[#393a3b] items-center gap-3">
                <AppIcon
                  android="error_outline"
                  ios="exclamationmark.triangle"
                  size={36}
                  color="#ef4444"
                />
                <Text className="text-sm font-semibold text-rose-600 dark:text-rose-400 text-center">
                  {activeError}
                </Text>
                <Pressable
                  onPress={() => executeSearch(trimmedQuery, activeTab)}
                  className="rounded-xl bg-primary-500 px-4 py-2 mt-1 active:opacity-90"
                >
                  <Text className="text-xs font-bold text-white">
                    {locale === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}
                  </Text>
                </Pressable>
              </View>
            ) : !results || activeTabCount === 0 ? (
              /* No Results Empty State */
              <View className="rounded-xl bg-white dark:bg-[#242526] border border-[#e4e6eb] dark:border-[#393a3b]">
                <EmptyState
                  iconAndroid="search"
                  iconIos="magnifyingglass"
                  title={
                    locale === 'bn'
                      ? `"${trimmedQuery}"-এর জন্য কোনো ফলাফল পাওয়া যায়নি`
                      : `We didn't find any results for "${trimmedQuery}"`
                  }
                  description={
                    locale === 'bn'
                      ? 'বানান সঠিক আছে কি না যাচাই করুন অথবা অন্য কোনো শব্দ দিয়ে মানুষ, দোয়া বা গ্রুপ খুঁজুন।'
                      : 'Make sure all words are spelled correctly or try different keywords for people, duas, or groups.'
                  }
                  className="py-10"
                />
              </View>
            ) : (
              <View className="gap-3.5">
                {/* 1. PEOPLE */}
                {(activeTab === 'ALL' || activeTab === 'USERS') &&
                results.users.length > 0 ? (
                  <View className="rounded-xl bg-white dark:bg-[#242526] p-4 border border-[#e4e6eb] dark:border-[#393a3b] gap-2 select-none">
                    <View className="flex-row items-center justify-between border-b border-[#e4e6eb] dark:border-[#393a3b] pb-2 select-none">
                      <View className="flex-row items-center gap-1.5 select-none">
                        <AppIcon android="person" size={16} color="#0866FF" />
                        <Text
                          selectable={false}
                          className="text-sm font-bold text-[#050505] dark:text-[#e4e6eb] select-none"
                        >
                          {locale === 'bn' ? 'মানুষ' : 'People'} (
                          {results.users.length})
                        </Text>
                      </View>
                    </View>

                    <View className="divide-y divide-[#e4e6eb] dark:divide-[#393a3b] select-none">
                      {results.users.map((u) => {
                        const relation = getUserRelation(u);
                        const isWorking = actionLoadingId === u.id;
                        return (
                          <View
                            key={u.id}
                            className="py-3.5 flex-row items-center justify-between gap-3 select-none"
                          >
                            <Pressable
                              onPress={() => handleOpenUserProfile(u)}
                              className="flex-row items-center gap-3.5 min-w-0 flex-1 pr-2 active:opacity-80 select-none"
                            >
                              <UserAvatar
                                avatarUrl={u.avatarUrl}
                                name={u.name}
                                size="lg"
                                sizePx={48}
                              />
                              <View className="min-w-0 flex-1 select-none">
                                <Text
                                  selectable={false}
                                  numberOfLines={1}
                                  className="text-base font-bold text-[#050505] dark:text-[#e4e6eb] select-none"
                                >
                                  {u.name}
                                </Text>
                                <Text
                                  selectable={false}
                                  numberOfLines={1}
                                  className="text-[14px] text-[#65676b] dark:text-[#b0b3b8] mt-0.5 select-none"
                                >
                                  @{u.username}
                                  {u.location ? ` • ${u.location}` : ''}
                                </Text>
                              </View>
                            </Pressable>

                            {relation === 'SELF' ? null : relation === 'FRIENDS' ? (
                              <Pressable
                                onPress={() => handleMessageUser(u)}
                                className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary-50 dark:bg-primary-950/60 active:opacity-80 shrink-0 select-none"
                              >
                                <AppIcon
                                  android="chat_bubble"
                                  size={16}
                                  color="#0866FF"
                                />
                                <Text
                                  selectable={false}
                                  className="text-[14px] font-bold text-[#0866FF] dark:text-[#4599ff] select-none"
                                >
                                  {locale === 'bn' ? 'মেসেজ' : 'Message'}
                                </Text>
                              </Pressable>
                            ) : relation === 'REQUEST_SENT' ? (
                              <View
                                style={{
                                  borderColor: isDark ? '#3e4042' : '#ced0d4',
                                }}
                                className="px-3.5 py-2 rounded-xl border bg-[#e6e9ef] dark:bg-[#3a3b3c] shrink-0 select-none"
                              >
                                <Text
                                  selectable={false}
                                  className="text-[14px] font-bold text-[#65676b] dark:text-[#b0b3b8] select-none"
                                >
                                  {locale === 'bn' ? 'পাঠানো হয়েছে' : 'Requested'}
                                </Text>
                              </View>
                            ) : relation === 'REQUEST_RECEIVED' ? (
                              <Pressable
                                onPress={() => handleAcceptRequest(u)}
                                disabled={isWorking}
                                className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary-500 active:bg-primary-600 disabled:opacity-70 shrink-0 select-none"
                              >
                                {isWorking ? (
                                  <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                  <Text
                                    selectable={false}
                                    className="text-[14px] font-bold text-white select-none"
                                  >
                                    {locale === 'bn' ? 'গ্রহণ করুন' : 'Confirm'}
                                  </Text>
                                )}
                              </Pressable>
                            ) : (
                              <Pressable
                                onPress={() => handleAddFriend(u)}
                                disabled={isWorking}
                                className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 active:bg-indigo-700 disabled:opacity-70 shrink-0 select-none"
                              >
                                {isWorking ? (
                                  <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                  <>
                                    <AppIcon
                                      android="person_add"
                                      size={16}
                                      color="#ffffff"
                                    />
                                    <Text
                                      selectable={false}
                                      className="text-[14px] font-bold text-white select-none"
                                    >
                                      {locale === 'bn' ? 'অ্যাড ফ্রেন্ড' : 'Add Friend'}
                                    </Text>
                                  </>
                                )}
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {/* 2. DUAS & SUPPLICATIONS */}
                {(activeTab === 'ALL' || activeTab === 'DUAS') &&
                results.duas.length > 0 ? (
                  <View className="rounded-xl bg-white dark:bg-[#242526] p-4 border border-[#e4e6eb] dark:border-[#393a3b] gap-2">
                    <View className="flex-row items-center justify-between border-b border-[#e4e6eb] dark:border-[#393a3b] pb-2 select-none">
                      <View className="flex-row items-center gap-1.5 select-none">
                        <AppIcon
                          android="menu_book"
                          size={16}
                          color="#10b981"
                        />
                        <Text
                          selectable={false}
                          className="text-sm font-bold text-[#050505] dark:text-[#e4e6eb] select-none"
                        >
                          {locale === 'bn'
                            ? 'দোয়া ও যিকির'
                            : 'Duas & Supplications'}{' '}
                          ({results.duas.length})
                        </Text>
                      </View>
                    </View>

                    <View className="divide-y divide-[#e4e6eb] dark:divide-[#393a3b]">
                      {results.duas.map((dua) => (
                        <Pressable
                          key={dua.id}
                          onPress={() => handleSelectDua(dua)}
                          className="py-3 gap-1.5"
                        >
                          <View className="flex-row items-start justify-between gap-2">
                            <View className="flex-1 gap-1">
                              <Text
                                selectable={true}
                                className="font-bold text-sm text-[#050505] dark:text-[#e4e6eb] select-text"
                              >
                                {dua.title}
                              </Text>
                              {dua.category ? (
                                <View className="self-start rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 select-none">
                                  <Text
                                    selectable={false}
                                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 select-none"
                                  >
                                    {dua.category.name}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <View className="rounded-lg bg-[#e6e9ef] dark:bg-[#3a3b3c] px-3 py-1.5 shrink-0 select-none">
                              <Text
                                selectable={false}
                                className="text-xs font-bold text-[#050505] dark:text-[#e4e6eb] select-none"
                              >
                                {locale === 'bn' ? 'দোয়া পড়ুন' : 'Read Dua'}
                              </Text>
                            </View>
                          </View>

                          {dua.arabicText ? (
                            <Text
                              selectable={true}
                              className="text-base text-right text-[#050505] dark:text-[#e4e6eb] leading-relaxed pt-1 select-text"
                            >
                              {dua.arabicText}
                            </Text>
                          ) : null}

                          {dua.meaningBangla ? (
                            <Text
                              selectable={true}
                              numberOfLines={2}
                              className="text-xs text-[#65676b] dark:text-[#b0b3b8] select-text"
                            >
                              {dua.meaningBangla}
                            </Text>
                          ) : null}
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* 3. GROUPS */}
                {(activeTab === 'ALL' || activeTab === 'GROUPS') &&
                results.groups.length > 0 ? (
                  <View className="rounded-xl bg-white dark:bg-[#242526] p-4 border border-[#e4e6eb] dark:border-[#393a3b] gap-2 select-none">
                    <View className="flex-row items-center justify-between border-b border-[#e4e6eb] dark:border-[#393a3b] pb-2 select-none">
                      <View className="flex-row items-center gap-1.5 select-none">
                        <AppIcon android="groups" size={16} color="#3b82f6" />
                        <Text
                          selectable={false}
                          className="text-sm font-bold text-[#050505] dark:text-[#e4e6eb] select-none"
                        >
                          {locale === 'bn' ? 'গ্রুপসমূহ' : 'Groups'} (
                          {results.groups.length})
                        </Text>
                      </View>
                    </View>

                    <View className="divide-y divide-[#e4e6eb] dark:divide-[#393a3b] select-none">
                      {results.groups.map((group) => (
                        <Pressable
                          key={group.id}
                          onPress={() => handleSelectGroup(group)}
                          className="flex-row items-center justify-between py-2.5 gap-3 select-none"
                        >
                          <View className="flex-row items-center gap-3 min-w-0 flex-1 select-none">
                            <View className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950/50 select-none">
                              <AppIcon
                                android="groups"
                                size={20}
                                color="#2563eb"
                              />
                            </View>
                            <View className="min-w-0 flex-1 select-none">
                              <Text
                                selectable={false}
                                numberOfLines={1}
                                className="font-bold text-sm text-[#050505] dark:text-[#e4e6eb] select-none"
                              >
                                {group.name}
                              </Text>
                              <Text
                                selectable={false}
                                className="text-xs text-[#65676b] dark:text-[#b0b3b8] select-none"
                              >
                                {group._count?.members || 0} members •{' '}
                                {group.visibility.toLowerCase()}
                              </Text>
                            </View>
                          </View>

                          <View className="rounded-lg bg-blue-50 dark:bg-blue-950/40 px-3 py-1.5 select-none">
                            <Text
                              selectable={false}
                              className="text-xs font-bold text-blue-600 dark:text-blue-400 select-none"
                            >
                              {locale === 'bn' ? 'গ্রুপ দেখুন' : 'View Group'}
                            </Text>
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* 4. POSTS */}
                {(activeTab === 'ALL' || activeTab === 'POSTS') &&
                results.posts.length > 0 ? (
                  <View className="gap-2.5">
                    <View className="rounded-xl bg-white dark:bg-[#242526] px-4 py-3 border border-[#e4e6eb] dark:border-[#393a3b] flex-row items-center justify-between">
                      <View className="flex-row items-center gap-1.5">
                        <AppIcon android="article" size={16} color="#a855f7" />
                        <Text className="text-sm font-bold text-[#050505] dark:text-[#e4e6eb]">
                          {locale === 'bn' ? 'পোস্টসমূহ' : 'Posts'} (
                          {results.posts.length})
                        </Text>
                      </View>
                    </View>

                    <View className="rounded-2xl overflow-hidden border border-[#e4e6eb] dark:border-[#393a3b] bg-white dark:bg-[#242526]">
                      {results.posts.map((post, index) => (
                        <React.Fragment key={post.id}>
                          {index > 0 && (
                            <View className="h-2 w-full bg-[#e6e9ef] dark:bg-[#18191a] border-y border-[#e4e6eb] dark:border-[#393a3b]" />
                          )}
                          <FeedPostCard post={post} defaultShowArabic={true} />
                        </React.Fragment>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
