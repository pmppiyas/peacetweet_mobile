import { apiClient } from '@/lib/api/client';
import { API_ENDPOINTS } from '@/constants/api';
import { CreatePostInput, FeedItem } from '@/features/feed/types/feed.types';
import {
  GroupItem,
  GroupMembersResponse,
  GroupsResponse,
} from '../types/groups.types';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type GroupPostListener = (groupId: string, post: FeedItem) => void;
const groupPostListeners = new Set<GroupPostListener>();

export function subscribeToGroupPostCreated(
  listener: GroupPostListener
): () => void {
  groupPostListeners.add(listener);
  return () => {
    groupPostListeners.delete(listener);
  };
}

export function notifyGroupPostCreated(
  groupId: string,
  post: FeedItem
): void {
  groupPostListeners.forEach((fn) => {
    try {
      fn(groupId, post);
    } catch {}
  });
}

export const groupsApi = {
  // Discover all groups
  discoverGroups: async (params?: {
    search?: string;
    cursor?: string;
    limit?: number;
    visibility?: string;
  }): Promise<GroupsResponse> => {
    const res = await apiClient.get<any>(API_ENDPOINTS.GROUPS.LIST, { params });
    const payload = res?.data?.data || res?.data || {};
    const items = payload.items || (Array.isArray(payload) ? payload : []);
    return {
      items,
      nextCursor: payload.nextCursor,
    };
  },

  // Get current user's joined groups
  getMyGroups: async (params?: {
    search?: string;
    cursor?: string;
    limit?: number;
  }): Promise<GroupsResponse> => {
    const res = await apiClient.get<any>(API_ENDPOINTS.GROUPS.MY, { params });
    const payload = res?.data?.data || res?.data || {};
    const items = payload.items || (Array.isArray(payload) ? payload : []);
    return {
      items,
      nextCursor: payload.nextCursor,
    };
  },

  // Get single group detail by slug or UUID
  getGroupDetail: async (slugOrId: string): Promise<GroupItem> => {
    const isUuid = UUID_RE.test(slugOrId);
    const primaryEndpoint = isUuid
      ? API_ENDPOINTS.GROUPS.DETAIL(slugOrId)
      : API_ENDPOINTS.GROUPS.BY_SLUG(slugOrId);
    const fallbackEndpoint = isUuid
      ? API_ENDPOINTS.GROUPS.BY_SLUG(slugOrId)
      : API_ENDPOINTS.GROUPS.DETAIL(slugOrId);

    try {
      const res = await apiClient.get<any>(primaryEndpoint);
      return res?.data?.data || res?.data;
    } catch {
      const res = await apiClient.get<any>(fallbackEndpoint);
      return res?.data?.data || res?.data;
    }
  },

  // Get posts inside a group
  getGroupPosts: async (
    groupId: string,
    params?: { cursor?: string; limit?: number }
  ): Promise<{ items: FeedItem[]; nextCursor?: string | null }> => {
    const res = await apiClient.get<any>(API_ENDPOINTS.GROUPS.POSTS(groupId), {
      params,
    });
    const payload = res?.data?.data || res?.data || {};
    const items = payload.items || (Array.isArray(payload) ? payload : []);
    return {
      items,
      nextCursor: payload.nextCursor,
    };
  },

  // Create a post inside a group (supports TEXT, photo/media, background, feeling, DUA, BLOOD_REQUEST)
  createGroupPost: async (
    groupId: string,
    input: string | CreatePostInput
  ): Promise<FeedItem> => {
    const payload =
      typeof input === 'string'
        ? { type: 'TEXT' as const, content: input }
        : input;
    const res = await apiClient.post<any>(
      API_ENDPOINTS.GROUPS.POSTS(groupId),
      payload
    );
    const created = (res?.data?.data || res?.data) as FeedItem;
    if (created?.id) {
      notifyGroupPostCreated(groupId, created);
    }
    return created;
  },

  // Get members inside a group
  getGroupMembers: async (
    groupId: string,
    params?: { cursor?: string; limit?: number; search?: string }
  ): Promise<GroupMembersResponse> => {
    const res = await apiClient.get<any>(
      API_ENDPOINTS.GROUPS.MEMBERS(groupId),
      { params }
    );
    const payload = res?.data?.data || res?.data || {};
    const items = payload.items || (Array.isArray(payload) ? payload : []);
    return {
      items,
      nextCursor: payload.nextCursor,
    };
  },

  // Join group
  joinGroup: async (groupId: string): Promise<any> => {
    const res = await apiClient.post<any>(API_ENDPOINTS.GROUPS.JOIN(groupId));
    return res?.data?.data || res?.data;
  },

  // Leave group
  leaveGroup: async (groupId: string): Promise<any> => {
    const res = await apiClient.delete<any>(API_ENDPOINTS.GROUPS.LEAVE(groupId));
    return res?.data?.data || res?.data;
  },

  // Cancel join request
  cancelJoinRequest: async (groupId: string): Promise<any> => {
    const res = await apiClient.delete<any>(API_ENDPOINTS.GROUPS.CANCEL_REQUEST(groupId));
    return res?.data?.data || res?.data;
  },

  // Send a group invite notification to a friend
  inviteToGroup: async (
    groupId: string,
    targetUserId: string
  ): Promise<{
    invited: boolean;
    alreadyMember?: boolean;
    alreadyInvited?: boolean;
    message?: string;
  }> => {
    const res = await apiClient.post<any>(API_ENDPOINTS.GROUPS.INVITE(groupId), {
      targetUserId,
    });
    return res?.data?.data || res?.data || { invited: true };
  },

  // Get friend IDs with pending unread invites sent by current user for this group
  getSentGroupInvites: async (groupId: string): Promise<string[]> => {
    const res = await apiClient.get<any>(
      API_ENDPOINTS.GROUPS.SENT_INVITES(groupId)
    );
    const payload = res?.data?.data || res?.data || {};
    return Array.isArray(payload.invitedUserIds) ? payload.invitedUserIds : [];
  },
};
