export type GroupVisibility = 'PUBLIC' | 'PRIVATE';
export type GroupMembershipStatus =
  | 'OWNER'
  | 'ADMIN'
  | 'MODERATOR'
  | 'MEMBER'
  | 'PENDING'
  | 'NONE';

export interface GroupMembershipInfo {
  status: GroupMembershipStatus;
  role: string | null;
  requestId: string | null;
}

export interface GroupItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  avatarUrl: string | null;
  coverUrl?: string | null;
  rules?: string | null;
  visibility: GroupVisibility;
  memberCount: number;
  postCount?: number;
  membership?: GroupMembershipInfo;
  createdAt?: string;
  updatedAt?: string;
}

export interface GroupMemberItem {
  id: string;
  groupId: string;
  role: 'OWNER' | 'ADMIN' | 'MODERATOR' | 'MEMBER';
  joinedAt: string;
  user: {
    id: string;
    name: string;
    username: string;
    avatarUrl?: string | null;
  };
}

export interface GroupMembersResponse {
  items: GroupMemberItem[];
  nextCursor?: string | null;
}

export interface GroupsResponse {
  items: GroupItem[];
  nextCursor?: string | null;
}
