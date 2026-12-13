import { useCallback, useEffect, useRef, useState } from 'react';
import { feedApi, subscribeToPostCommentSynced } from '@/features/feed/api/feed.api';
import { PostComment } from '@/features/feed/types/feed.types';
import {
  insertOptimisticComment,
  removeOptimisticComment,
  resolveOptimisticComment,
} from '@/features/feed/components/CommentsBottomSheetModal';
import { CACHE_KEYS, queryCache } from '@/lib/cache/queryCache';
import { soundEffects } from '@/lib/sound/soundEffects';
import { useAuth } from '@/providers/AuthProvider';
import { useFeed } from '@/providers/FeedProvider';

const STALE_AFTER_MS = 15_000;

type CommentsListener = (comments: PostComment[]) => void;

const commentListeners = new Map<string, Set<CommentsListener>>();
const lastFetchedAtMap = new Map<string, number>();
const lastMutationAtMap = new Map<string, number>();
const draftTextMap = new Map<string, string>();
const inFlightFetchMap = new Map<string, Promise<void>>();

function subscribeComments(postId: string, listener: CommentsListener) {
  let set = commentListeners.get(postId);
  if (!set) {
    set = new Set();
    commentListeners.set(postId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      commentListeners.delete(postId);
    }
  };
}

function writeCommentsCache(
  postId: string,
  updater: PostComment[] | ((prev: PostComment[]) => PostComment[])
): PostComment[] {
  const key = CACHE_KEYS.POST_COMMENTS(postId);
  const prev = queryCache.get<PostComment[]>(key) || [];
  const next = typeof updater === 'function' ? updater(prev) : updater;
  queryCache.set(key, next, false);
  const listeners = commentListeners.get(postId);
  if (listeners) {
    listeners.forEach((listener) => listener(next));
  }
  return next;
}

function collectPendingTempComments(list: PostComment[]): PostComment[] {
  const pending: PostComment[] = [];
  for (const item of list) {
    if (item.id.startsWith('temp-')) {
      pending.push(item);
    } else if (item.replies && item.replies.length > 0) {
      pending.push(...collectPendingTempComments(item.replies));
    }
  }
  return pending;
}

function mergeServerWithPending(
  prev: PostComment[],
  serverList: PostComment[]
): PostComment[] {
  const pending = collectPendingTempComments(prev);
  if (pending.length === 0) return serverList;
  let merged = serverList;
  for (const item of pending) {
    merged = insertOptimisticComment(merged, item);
  }
  return merged;
}

/**
 * Shared comment list, cache, draft text, and optimistic submission hook for a post.
 * Prevents skeleton reloads across repeated opens and keeps Feed, Photo Viewer, and Post Detail in sync.
 */
export function usePostComments(postId: string | null | undefined) {
  const { user } = useAuth();
  const { updateCommentCount } = useFeed();

  const validPostId =
    postId && !postId.startsWith('temp-') && !postId.startsWith('photo-')
      ? postId
      : null;

  const [comments, setCommentsState] = useState<PostComment[]>(() =>
    validPostId
      ? queryCache.get<PostComment[]>(CACHE_KEYS.POST_COMMENTS(validPostId)) || []
      : []
  );
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [commentText, setCommentTextState] = useState<string>(() =>
    validPostId ? draftTextMap.get(validPostId) || '' : ''
  );

  const activePostIdRef = useRef(validPostId);
  activePostIdRef.current = validPostId;

  useEffect(() => {
    if (!validPostId) {
      setCommentsState([]);
      setCommentTextState('');
      setIsLoadingComments(false);
      return;
    }

    const key = CACHE_KEYS.POST_COMMENTS(validPostId);
    setCommentsState(queryCache.get<PostComment[]>(key) || []);
    setCommentTextState(draftTextMap.get(validPostId) || '');
    setIsLoadingComments(false);

    const unsubComments = subscribeComments(validPostId, (next) => {
      if (activePostIdRef.current === validPostId) {
        setCommentsState(next);
      }
    });

    const unsubSocket = subscribeToPostCommentSynced((payload) => {
      if (payload.postId !== validPostId) return;
      if (payload.deletedIds && payload.deletedIds.length > 0) {
        const deletedSet = new Set(payload.deletedIds);
        writeCommentsCache(validPostId, (prev) => {
          let next = prev;
          deletedSet.forEach((id) => {
            next = removeOptimisticComment(next, id);
          });
          return next;
        });
        return;
      }
      if (payload.comment?.id) {
        writeCommentsCache(validPostId, (prev) => {
          const exists = prev.some(
            (c) =>
              c.id === payload.comment!.id ||
              (c.replies || []).some((r) => r.id === payload.comment!.id)
          );
          if (exists) return prev;
          return insertOptimisticComment(prev, payload.comment!);
        });
      }
    });

    return () => {
      unsubComments();
      unsubSocket();
    };
  }, [validPostId]);

  const setCommentText = useCallback(
    (next: string) => {
      setCommentTextState(next);
      if (validPostId) {
        if (next) {
          draftTextMap.set(validPostId, next);
        } else {
          draftTextMap.delete(validPostId);
        }
      }
    },
    [validPostId]
  );

  const setComments = useCallback(
    (updater: PostComment[] | ((prev: PostComment[]) => PostComment[])) => {
      if (!validPostId) {
        setCommentsState((prev) =>
          typeof updater === 'function' ? updater(prev) : updater
        );
        return;
      }
      const next = writeCommentsCache(validPostId, updater);
      setCommentsState(next);
    },
    [validPostId]
  );

  const loadComments = useCallback(
    async (limit = 30, force = false) => {
      if (!validPostId) return;

      const key = CACHE_KEYS.POST_COMMENTS(validPostId);
      const hasCached = queryCache.has(key);
      const lastFetchedAt = lastFetchedAtMap.get(validPostId) || 0;
      const isFresh = hasCached && Date.now() - lastFetchedAt < STALE_AFTER_MS;

      if (hasCached) {
        setIsLoadingComments(false);
        if (!force && isFresh) {
          return;
        }
      } else {
        setIsLoadingComments(true);
      }

      const existingRequest = inFlightFetchMap.get(validPostId);
      if (existingRequest) {
        await existingRequest;
        if (activePostIdRef.current === validPostId) {
          setIsLoadingComments(false);
        }
        return;
      }

      const fetchStartedAt = Date.now();
      const targetId = validPostId;
      const req = feedApi
        .getComments(targetId, limit)
        .then((res) => {
          const list = ((res as any)?.data ?? res) as PostComment[];
          if (Array.isArray(list)) {
            lastFetchedAtMap.set(targetId, Date.now());
            const mutatedAfterFetchStart =
              (lastMutationAtMap.get(targetId) || 0) > fetchStartedAt;
            if (!mutatedAfterFetchStart) {
              writeCommentsCache(targetId, (prev) =>
                mergeServerWithPending(prev, list)
              );
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          inFlightFetchMap.delete(targetId);
          if (activePostIdRef.current === targetId) {
            setIsLoadingComments(false);
          }
        });

      inFlightFetchMap.set(targetId, req);
      await req;
    },
    [validPostId]
  );

  const submitComment = useCallback(
    ({
      parentId,
      textToSend,
      currentCount,
      onCountChange,
    }: {
      parentId?: string | null;
      textToSend?: string;
      currentCount: number;
      onCountChange: (updater: number | ((prev: number) => number)) => void;
    }) => {
      if (!validPostId) return;
      const trimmed = (textToSend ?? commentText).trim();
      if (!trimmed) return;

      const targetId = validPostId;
      const tempId = `temp-comment-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const optimisticComment: PostComment = {
        id: tempId,
        postId: targetId,
        parentId: parentId || null,
        content: trimmed,
        createdAt: new Date().toISOString(),
        isPosting: true,
        replies: [],
        replyCount: 0,
        author: {
          id: user?.id || 'me',
          name: user?.name || 'User',
          username: user?.username || 'user',
          avatar: user?.avatarUrl || (user as any)?.avatar || null,
        },
      };

      lastMutationAtMap.set(targetId, Date.now());
      soundEffects.playPost();
      setCommentText('');
      writeCommentsCache(targetId, (prev) =>
        insertOptimisticComment(prev, optimisticComment)
      );

      const optimisticCount = currentCount + 1;
      onCountChange(optimisticCount);
      // Defer global FeedProvider items update so the entire feed does not re-render on the Send frame
      setTimeout(() => {
        updateCommentCount(targetId, optimisticCount);
      }, 120);

      feedApi
        .createComment(targetId, trimmed, parentId)
        .then((res) => {
          const payload = (res as any)?.data ?? res;
          lastMutationAtMap.set(targetId, Date.now());
          lastFetchedAtMap.set(targetId, Date.now());
          writeCommentsCache(targetId, (prev) =>
            resolveOptimisticComment(prev, tempId, payload?.comment)
          );
          if (typeof payload?.commentCount === 'number') {
            onCountChange((prev) => Math.max(prev, payload.commentCount));
            setTimeout(() => {
              updateCommentCount(targetId, payload.commentCount);
            }, 0);
          }
        })
        .catch(() => {
          lastMutationAtMap.set(targetId, Date.now());
          writeCommentsCache(targetId, (prev) =>
            removeOptimisticComment(prev, tempId)
          );
          onCountChange((prev) => Math.max(0, prev - 1));
          setTimeout(() => {
            updateCommentCount(targetId, currentCount);
          }, 0);
        });
    },
    [commentText, setCommentText, updateCommentCount, user, validPostId]
  );

  return {
    comments,
    setComments,
    isLoadingComments,
    commentText,
    setCommentText,
    loadComments,
    submitComment,
  };
}
