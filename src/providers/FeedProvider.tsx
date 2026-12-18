import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { router } from 'expo-router';
import {
  feedApi,
  mergeUpdatedFeedItem,
  notifyPostDeleted,
  notifyPostUpdated,
  notifyPostStatsUpdated,
  notifyPostCommentSynced,
} from '@/features/feed/api/feed.api';
import {
  CreatePostInput,
  FeedItem,
} from '@/features/feed/types/feed.types';
import { bookmarkApi } from '@/features/bookmark/api/bookmark.api';
import { chatApi } from '@/features/chat/api/chat.api';
import { notificationsApi } from '@/features/notifications/api/notifications.api';
import { CACHE_KEYS, queryCache } from '@/lib/cache/queryCache';
import { TimeSlot } from '@/types/saved.types';
import { getAppSocket, initAppSocket } from '@/lib/socket/socket';
import { soundEffects } from '@/lib/sound/soundEffects';
import { useAuth } from './AuthProvider';

interface FeedContextType {
  items: FeedItem[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  refreshFeed: () => Promise<void>;
  createPost: (input: CreatePostInput) => Promise<FeedItem>;
  updatePost: (postId: string, input: Partial<CreatePostInput>) => Promise<FeedItem | null>;
  toggleReaction: (postId: string, currentlyReacted: boolean) => Promise<void>;
  toggleSave: (postId: string, currentlySaved: boolean) => Promise<void>;
  updatePostTimeSlot: (postId: string, timeSlot: TimeSlot | null) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  updateCommentCount: (postId: string, count: number) => void;
}

const FeedContext = createContext<FeedContextType | undefined>(undefined);

export function FeedProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const [items, setItems] = useState<FeedItem[]>(
    () => queryCache.get<FeedItem[]>(CACHE_KEYS.FEED_ITEMS) || []
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !queryCache.has(CACHE_KEYS.FEED_ITEMS)
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateFeedState = useCallback(
    (updater: FeedItem[] | ((prev: FeedItem[]) => FeedItem[])) => {
      setItems((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        queryCache.set(CACHE_KEYS.FEED_ITEMS, next);
        return next;
      });
    },
    []
  );

  const fetchFeed = useCallback(
    async (silent = false) => {
      if (!silent && !queryCache.has(CACHE_KEYS.FEED_ITEMS)) {
        setIsLoading(true);
      }
      setError(null);
      try {
        const response = await feedApi.getFeed({ limit: 30 });
        const feedData = (response as any)?.data ?? response;
        const list: FeedItem[] = Array.isArray(feedData?.items)
          ? feedData.items
          : Array.isArray(feedData)
            ? feedData
            : [];
        updateFeedState(list);
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Failed to load feed from localhost:5000'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [updateFeedState]
  );

  useEffect(() => {
    fetchFeed(queryCache.has(CACHE_KEYS.FEED_ITEMS));

    // Pre-warm cache for Saved, Messages, and Notifications tabs after initial UI settles
    if (!isAuthenticated) return;

    const timer = setTimeout(() => {
      if (!queryCache.has(CACHE_KEYS.SAVED_ITEMS)) {
        bookmarkApi
          .getSavedItems({ timeSlot: 'all', type: 'ALL', limit: 50 })
          .then((res) => {
            const list = ((res as any)?.data ?? res) as any[];
            if (Array.isArray(list)) {
              queryCache.set(CACHE_KEYS.SAVED_ITEMS, list);
            }
          })
          .catch(() => {});
      }
      if (!queryCache.has(CACHE_KEYS.CHAT_CONVERSATIONS)) {
        chatApi
          .getConversations()
          .then((list) => {
            queryCache.set(CACHE_KEYS.CHAT_CONVERSATIONS, list);
          })
          .catch(() => {});
      }
      if (!queryCache.has(CACHE_KEYS.NOTIFICATIONS_LIST)) {
        notificationsApi
          .getNotifications({ page: 1, limit: 40 })
          .then((res) => {
            const fetched = res.data || [];
            const existing =
              queryCache.get<any[]>(CACHE_KEYS.NOTIFICATIONS_LIST) || [];
            if (existing.length === 0) {
              queryCache.set(CACHE_KEYS.NOTIFICATIONS_LIST, fetched);
            } else {
              const seenIds = new Set(fetched.map((n: any) => n.id));
              const socketFirst = existing.filter((n: any) => !seenIds.has(n.id));
              queryCache.set(CACHE_KEYS.NOTIFICATIONS_LIST, [
                ...socketFirst,
                ...fetched,
              ]);
            }
          })
          .catch(() => {});
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [fetchFeed, isAuthenticated]);

  // Real-time Socket.io sync for post reactions and comments across Feed / Group / Profile / Detail
  const hadConnectedOnceRef = useRef(false);

  useEffect(() => {
    const s = initAppSocket() || getAppSocket();
    if (!s) return;

    const handleConnect = () => {
      if (hadConnectedOnceRef.current) {
        fetchFeed(true);
      }
      hadConnectedOnceRef.current = true;
    };

    if (s.connected) {
      hadConnectedOnceRef.current = true;
    }

    const handleReactionUpdated = (payload: {
      postId: string;
      reactionCount: number;
      actorId?: string;
      hasReacted?: boolean;
    }) => {
      if (!payload?.postId || typeof payload.reactionCount !== 'number') return;
      const isSelf = Boolean(user?.id && payload.actorId === user.id);

      updateFeedState((prev) =>
        prev.map((item) =>
          item.id === payload.postId
            ? {
                ...item,
                ...(isSelf && typeof payload.hasReacted === 'boolean'
                  ? {
                      viewer: {
                        ...item.viewer,
                        hasReacted: payload.hasReacted,
                      },
                    }
                  : {}),
                stats: {
                  ...item.stats,
                  reactionCount: payload.reactionCount,
                },
              }
            : item
        )
      );

      notifyPostStatsUpdated({
        postId: payload.postId,
        reactionCount: payload.reactionCount,
        ...(isSelf && typeof payload.hasReacted === 'boolean'
          ? { hasReacted: payload.hasReacted }
          : {}),
      });
    };

    const handleCommentCreated = (payload: {
      postId: string;
      commentCount: number;
      comment?: any;
    }) => {
      if (!payload?.postId) return;
      if (typeof payload.commentCount === 'number') {
        updateFeedState((prev) =>
          prev.map((item) =>
            item.id === payload.postId
              ? {
                  ...item,
                  stats: {
                    ...item.stats,
                    commentCount: payload.commentCount,
                  },
                }
              : item
          )
        );
        notifyPostStatsUpdated({
          postId: payload.postId,
          commentCount: payload.commentCount,
        });
      }
      notifyPostCommentSynced({
        postId: payload.postId,
        commentCount: payload.commentCount,
        comment: payload.comment,
      });
    };

    const handleCommentDeleted = (payload: {
      postId: string;
      commentCount: number;
      commentId: string;
      deletedIds?: string[];
    }) => {
      if (!payload?.postId) return;
      if (typeof payload.commentCount === 'number') {
        updateFeedState((prev) =>
          prev.map((item) =>
            item.id === payload.postId
              ? {
                  ...item,
                  stats: {
                    ...item.stats,
                    commentCount: payload.commentCount,
                  },
                }
              : item
          )
        );
        notifyPostStatsUpdated({
          postId: payload.postId,
          commentCount: payload.commentCount,
        });
      }
      const deletedIds =
        payload.deletedIds && payload.deletedIds.length > 0
          ? payload.deletedIds
          : payload.commentId
            ? [payload.commentId]
            : [];
      if (deletedIds.length > 0) {
        notifyPostCommentSynced({
          postId: payload.postId,
          commentCount: payload.commentCount,
          deletedIds,
        });
      }
    };

    s.on('connect', handleConnect);
    s.on('post:reaction_updated', handleReactionUpdated);
    s.on('post:comment_created', handleCommentCreated);
    s.on('post:comment_deleted', handleCommentDeleted);

    const appStateSub = AppState.addEventListener(
      'change',
      (state: AppStateStatus) => {
        if (state === 'active') {
          fetchFeed(true);
        }
      }
    );

    return () => {
      appStateSub.remove();
      s.off('connect', handleConnect);
      s.off('post:reaction_updated', handleReactionUpdated);
      s.off('post:comment_created', handleCommentCreated);
      s.off('post:comment_deleted', handleCommentDeleted);
    };
  }, [isAuthenticated, user?.id, updateFeedState, fetchFeed]);

  const refreshFeed = useCallback(async () => {
    setIsRefreshing(true);
    await fetchFeed(true);
  }, [fetchFeed]);

  const createPost = useCallback(
    async (input: CreatePostInput): Promise<FeedItem> => {
      const res = await feedApi.createPost(input);
      const created = ((res as any)?.data ?? res) as FeedItem;
      soundEffects.playPost();
      if (created && created.id) {
        updateFeedState((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      } else {
        await fetchFeed(true);
      }
      return created;
    },
    [fetchFeed, updateFeedState]
  );

  const toggleReaction = useCallback(
    async (postId: string, currentlyReacted: boolean) => {
      if (!isAuthenticated) {
        router.push('/login');
        return;
      }

      if (!currentlyReacted) {
        soundEffects.playReaction();
      }

      const nextReacted = !currentlyReacted;
      let optimisticCount = 0;

      // Optimistic update (writes to state + queryCache + broadcasts to other screens)
      updateFeedState((prev) =>
        prev.map((item) => {
          if (item.id !== postId) return item;
          optimisticCount = Math.max(
            0,
            (item.stats?.reactionCount || 0) + (currentlyReacted ? -1 : 1)
          );
          return {
            ...item,
            viewer: {
              ...item.viewer,
              hasReacted: nextReacted,
            },
            stats: {
              ...item.stats,
              reactionCount: optimisticCount,
            },
          };
        })
      );
      if (optimisticCount > 0 || currentlyReacted) {
        notifyPostStatsUpdated({
          postId,
          hasReacted: nextReacted,
          reactionCount: optimisticCount,
        });
      }

      try {
        const res = currentlyReacted
          ? await feedApi.unreactToPost(postId)
          : await feedApi.reactToPost(postId);
        const payload = (res as any)?.data ?? res;
        if (payload && typeof payload.reactionCount === 'number') {
          updateFeedState((prev) =>
            prev.map((item) =>
              item.id === postId
                ? {
                    ...item,
                    viewer: {
                      ...item.viewer,
                      hasReacted: Boolean(payload.hasReacted),
                    },
                    stats: {
                      ...item.stats,
                      reactionCount: payload.reactionCount,
                    },
                  }
                : item
            )
          );
          notifyPostStatsUpdated({
            postId,
            hasReacted: Boolean(payload.hasReacted),
            reactionCount: payload.reactionCount,
          });
        }
      } catch {
        // Revert on error
        await fetchFeed(true);
      }
    },
    [isAuthenticated, fetchFeed, updateFeedState]
  );

  const toggleSave = useCallback(
    async (postId: string, currentlySaved: boolean) => {
      if (!isAuthenticated) {
        router.push('/login');
        return;
      }

      if (!currentlySaved) {
        soundEffects.playSave();
      }

      // Optimistic update
      updateFeedState((prev) =>
        prev.map((item) =>
          item.id === postId
            ? {
                ...item,
                viewer: {
                  ...item.viewer,
                  hasSaved: !currentlySaved,
                },
                stats: {
                  ...item.stats,
                  saveCount: Math.max(
                    0,
                    (item.stats?.saveCount || 0) + (currentlySaved ? -1 : 1)
                  ),
                },
              }
            : item
        )
      );

      try {
        if (currentlySaved) {
          await feedApi.unsavePost(postId);
        } else {
          await feedApi.savePost(postId);
        }
      } catch {
        await fetchFeed(true);
      }
    },
    [isAuthenticated, fetchFeed, updateFeedState]
  );

  const updatePostTimeSlot = useCallback(
    async (postId: string, timeSlot: TimeSlot | null) => {
      if (!isAuthenticated) {
        router.push('/login');
        return;
      }

      setItems((prev) =>
        prev.map((item) =>
          item.id === postId
            ? {
                ...item,
                viewer: {
                  ...item.viewer,
                  hasSaved: true,
                  timeSlot,
                },
                stats: {
                  ...item.stats,
                  saveCount: item.viewer?.hasSaved
                    ? item.stats?.saveCount || 1
                    : (item.stats?.saveCount || 0) + 1,
                },
              }
            : item
        )
      );

      try {
        await bookmarkApi.updateTimeSlot({
          id: postId,
          type: 'POST',
          timeSlot,
        });
      } catch {
        await fetchFeed(true);
      }
    },
    [isAuthenticated, fetchFeed]
  );

  const updatePost = useCallback(
    async (
      postId: string,
      input: Partial<CreatePostInput>
    ): Promise<FeedItem | null> => {
      try {
        const res = await feedApi.updatePost(postId, input);
        const updated = (res as any)?.data ?? res;
        if (updated && updated.id) {
          updateFeedState((prev) =>
            prev.map((item) =>
              item.id === postId
                ? mergeUpdatedFeedItem(item, updated, input.bloodRequestData)
                : item
            )
          );
          queryCache.set(`post:detail:${postId}`, updated);
          notifyPostUpdated(updated);
          return updated;
        }
        return null;
      } catch (err) {
        throw err;
      }
    },
    [updateFeedState]
  );

  const deletePost = useCallback(async (postId: string) => {
    soundEffects.playDelete();
    updateFeedState((prev) => prev.filter((item) => item.id !== postId));
    queryCache.invalidate(`post:detail:${postId}`);
    notifyPostDeleted(postId);
    try {
      await feedApi.deletePost(postId);
    } catch {
      await fetchFeed(true);
    }
  }, [fetchFeed, updateFeedState]);

  const updateCommentCount = useCallback(
    (postId: string, count: number) => {
      updateFeedState((prev) =>
        prev.map((item) =>
          item.id === postId
            ? {
                ...item,
                stats: {
                  ...item.stats,
                  commentCount: count,
                },
              }
            : item
        )
      );
      notifyPostStatsUpdated({ postId, commentCount: count });
    },
    [updateFeedState]
  );

  const contextValue = useMemo(
    () => ({
      items,
      isLoading,
      isRefreshing,
      error,
      refreshFeed,
      createPost,
      updatePost,
      toggleReaction,
      toggleSave,
      updatePostTimeSlot,
      deletePost,
      updateCommentCount,
    }),
    [
      items,
      isLoading,
      isRefreshing,
      error,
      refreshFeed,
      createPost,
      updatePost,
      toggleReaction,
      toggleSave,
      updatePostTimeSlot,
      deletePost,
      updateCommentCount,
    ]
  );

  return (
    <FeedContext.Provider value={contextValue}>
      {children}
    </FeedContext.Provider>
  );
}

export function useFeed() {
  const ctx = useContext(FeedContext);
  if (!ctx) {
    throw new Error('useFeed must be used within a FeedProvider');
  }
  return ctx;
}
