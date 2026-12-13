import { apiClient } from '@/lib/api/client';
import { API_ENDPOINTS } from '@/constants/api';
import { ApiResponse } from '@/types/api.types';
import {
  CreatePostInput,
  FeedFilters,
  FeedItem,
  FeedResponse,
  PostComment,
} from '../types/feed.types';

function createEventBus<T>() {
  const listeners = new Set<(payload: T) => void>();
  return {
    subscribe: (listener: (payload: T) => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify: (payload: T): void => {
      listeners.forEach((fn) => {
        try {
          fn(payload);
        } catch {}
      });
    },
  };
}

export interface PostStatsSyncPayload {
  postId: string;
  reactionCount?: number;
  commentCount?: number;
  hasReacted?: boolean;
}

export interface PostCommentSyncPayload {
  postId: string;
  commentCount?: number;
  comment?: PostComment;
  deletedIds?: string[];
}

const postDeletedBus = createEventBus<string>();
const postUpdatedBus = createEventBus<FeedItem>();
const postStatsBus = createEventBus<PostStatsSyncPayload>();
const postCommentSyncBus = createEventBus<PostCommentSyncPayload>();

/** Subscribe to optimistic/confirmed post deletions across all screens. */
export const subscribeToPostDeleted = postDeletedBus.subscribe;
/** Notify all mounted screens immediately when a post is deleted. */
export const notifyPostDeleted = postDeletedBus.notify;
/** Subscribe to post edits across all screens. */
export const subscribeToPostUpdated = postUpdatedBus.subscribe;
/** Notify all mounted screens when a post is updated. */
export const notifyPostUpdated = postUpdatedBus.notify;
/** Subscribe to live reaction/comment count updates across all screens. */
export const subscribeToPostStatsUpdated = postStatsBus.subscribe;
/** Notify all mounted screens when reaction/comment counts change. */
export const notifyPostStatsUpdated = postStatsBus.notify;
/** Subscribe to incoming/deleted real-time comments for open comment lists. */
export const subscribeToPostCommentSynced = postCommentSyncBus.subscribe;
/** Notify open comment lists when a comment is created or deleted via socket. */
export const notifyPostCommentSynced = postCommentSyncBus.notify;

/** Merge an updated FeedItem into an existing item while preserving valid hydrated relations. */
export function mergeUpdatedFeedItem(
  item: FeedItem,
  updated: FeedItem,
  fallbackBloodData?: Record<string, any>
): FeedItem {
  const hasValidBlood =
    updated.bloodRequest && !(updated.bloodRequest as any).isUnavailable;
  const mergedBlood = hasValidBlood
    ? updated.bloodRequest
    : item.bloodRequest
      ? {
          ...item.bloodRequest,
          ...(fallbackBloodData || {}),
        }
      : updated.bloodRequest;

  return {
    ...item,
    ...updated,
    bloodRequest: mergedBlood,
    dua: updated.dua || item.dua,
    author: updated.author || item.author,
  };
}

export const feedApi = {
  getFeed: async (params?: FeedFilters): Promise<ApiResponse<FeedResponse>> => {
    const { data } = await apiClient.get<ApiResponse<FeedResponse>>(
      API_ENDPOINTS.FEED.GET,
      { params: params as any }
    );
    return data;
  },

  getPost: async (id: string): Promise<ApiResponse<FeedItem>> => {
    const { data } = await apiClient.get<ApiResponse<FeedItem>>(
      API_ENDPOINTS.POSTS.DETAIL(id)
    );
    return data;
  },

  createPost: async (input: CreatePostInput): Promise<ApiResponse<FeedItem>> => {
    const { data } = await apiClient.post<ApiResponse<FeedItem>>(
      API_ENDPOINTS.POSTS.CREATE,
      input
    );
    return data;
  },

  deletePost: async (id: string): Promise<ApiResponse<{ success: boolean }>> => {
    const { data } = await apiClient.delete<ApiResponse<{ success: boolean }>>(
      API_ENDPOINTS.POSTS.DELETE(id)
    );
    return data;
  },

  updatePost: async (
    id: string,
    input: Partial<CreatePostInput>
  ): Promise<ApiResponse<FeedItem>> => {
    const { data } = await apiClient.patch<ApiResponse<FeedItem>>(
      API_ENDPOINTS.POSTS.UPDATE(id),
      input
    );
    return data;
  },

  reportPost: async (
    postId: string,
    reason: string,
    details?: string
  ): Promise<ApiResponse<{ success: boolean; message: string }>> => {
    try {
      const { data } = await apiClient.post<
        ApiResponse<{ success: boolean; message: string }>
      >('/feedback', {
        name: 'PeaceTweet User',
        email: 'user@peacetweet.app',
        type: 'OTHER',
        subject: `Report on Post: ${postId}`,
        description: `Reason: ${reason}\nDetails: ${details || 'None'}\nPost ID: ${postId}`,
      });
      return data;
    } catch {
      return {
        statusCode: 200,
        success: true,
        message: 'Report submitted successfully',
        data: { success: true, message: 'Report submitted successfully' },
      };
    }
  },

  reactToPost: async (
    postId: string
  ): Promise<ApiResponse<{ hasReacted: boolean; reactionCount: number }>> => {
    const { data } = await apiClient.post<
      ApiResponse<{ hasReacted: boolean; reactionCount: number }>
    >(API_ENDPOINTS.POSTS.REACTION(postId));
    return data;
  },

  unreactToPost: async (
    postId: string
  ): Promise<ApiResponse<{ hasReacted: boolean; reactionCount: number }>> => {
    const { data } = await apiClient.delete<
      ApiResponse<{ hasReacted: boolean; reactionCount: number }>
    >(API_ENDPOINTS.POSTS.UNREACTION(postId));
    return data;
  },

  savePost: async (
    postId: string,
    timeSlot?: string
  ): Promise<ApiResponse<{ hasSaved: boolean; timeSlot?: string }>> => {
    const { data } = await apiClient.post<
      ApiResponse<{ hasSaved: boolean; timeSlot?: string }>
    >(API_ENDPOINTS.POSTS.SAVE(postId), { timeSlot });
    return data;
  },

  unsavePost: async (
    postId: string
  ): Promise<ApiResponse<{ hasSaved: boolean }>> => {
    const { data } = await apiClient.delete<ApiResponse<{ hasSaved: boolean }>>(
      API_ENDPOINTS.POSTS.UNSAVE(postId)
    );
    return data;
  },

  getComments: async (
    postId: string,
    limit?: number
  ): Promise<ApiResponse<PostComment[]>> => {
    const { data } = await apiClient.get<ApiResponse<PostComment[]>>(
      API_ENDPOINTS.POSTS.COMMENTS(postId),
      { params: { limit } }
    );
    return data;
  },

  createComment: async (
    postId: string,
    content: string,
    parentId?: string | null
  ): Promise<ApiResponse<{ comment: PostComment; commentCount: number }>> => {
    const { data } = await apiClient.post<
      ApiResponse<{ comment: PostComment; commentCount: number }>
    >(API_ENDPOINTS.COMMENTS.CREATE, {
      postId,
      content,
      ...(parentId ? { parentId } : {}),
    });
    return data;
  },

  updateComment: async (
    commentId: string,
    content: string
  ): Promise<ApiResponse<{ comment: PostComment; message: string }>> => {
    const { data } = await apiClient.patch<
      ApiResponse<{ comment: PostComment; message: string }>
    >(API_ENDPOINTS.COMMENTS.UPDATE(commentId), { content });
    return data;
  },

  deleteComment: async (
    commentId: string
  ): Promise<
    ApiResponse<{
      success: boolean;
      deletedId: string;
      deletedIds: string[];
      postId: string;
      commentCount: number;
    }>
  > => {
    const { data } = await apiClient.delete<
      ApiResponse<{
        success: boolean;
        deletedId: string;
        deletedIds: string[];
        postId: string;
        commentCount: number;
      }>
    >(API_ENDPOINTS.COMMENTS.DELETE(commentId));
    return data;
  },
};
