import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useUi } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { chatApi } from '@/features/chat/api/chat.api';
import { CACHE_KEYS, queryCache } from '@/lib/cache/queryCache';
import { getAppSocket, initAppSocket } from '@/lib/socket/socket';
import {
  ChatUser,
  ConversationItem,
  getOtherUserFromConversation,
} from '@/features/chat/types/chat.types';
import { ConversationSidebar } from '@/features/chat/components/ConversationSidebar';
import { ChatView } from '@/features/chat/components/ChatView';
import { AuthPromptScreen } from '@/components/ui/AuthPromptCard';
import { BOTTOM_NAV_CLEARANCE } from '@/components/navigation/navMetrics';

export default function MessagesScreen({
  isTabInstance = false,
}: {
  isTabInstance?: boolean;
} = {}) {
  if (!isTabInstance) {
    return null;
  }
  return <MessagesScreenContent />;
}

function MessagesScreenContent() {

  const {
    setActiveConversationId,
    setUnreadMessagesCount,
    setTabSwipeLocked,
  } = useUi();
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const pathname = usePathname();
  const params = useGlobalSearchParams<{
    conversationId?: string;
    userId?: string;
    user?: string;
    username?: string;
  }>();

  const [conversations, setConversationsState] = useState<ConversationItem[]>(
    () => queryCache.get<ConversationItem[]>(CACHE_KEYS.CHAT_CONVERSATIONS) || []
  );
  const [selectedConversation, setSelectedConversation] =
    useState<ConversationItem | null>(null);
  const [selectedConversationId, setSelectedConversationId] =
    useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !queryCache.has(CACHE_KEYS.CHAT_CONVERSATIONS)
  );
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    setTabSwipeLocked(Boolean(selectedConversationId));
    return () => {
      setTabSwipeLocked(false);
    };
  }, [selectedConversationId, setTabSwipeLocked]);

  const setConversations = useCallback(
    (
      updater:
        | ConversationItem[]
        | ((prev: ConversationItem[]) => ConversationItem[])
    ) => {
      setConversationsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        queryCache.set(CACHE_KEYS.CHAT_CONVERSATIONS, next);
        return next;
      });
    },
    []
  );

  const openConversation = useCallback(
    (conv: ConversationItem) => {
      setActiveConversationId(conv.id);
      setSelectedConversation(conv);
    },
    [setActiveConversationId]
  );

  const handledParamRef = useRef<string>('');

  const closeConversation = useCallback(() => {
    setActiveConversationId(null);
    setSelectedConversation(null);
  }, [setActiveConversationId]);

  const closeConversationWithParamReset = useCallback(() => {
    closeConversation();
    handledParamRef.current = '';
    if (params.userId || params.conversationId) {
      try {
        router.setParams({ userId: undefined, conversationId: undefined } as any);
      } catch {}
    }
  }, [closeConversation, params.userId, params.conversationId]);

  // Clean up activeConversationId when leaving the Messages screen entirely
  useEffect(() => {
    return () => {
      setActiveConversationId(null);
    };
  }, [setActiveConversationId]);

  // Android back swipe inside an active mobile chat returns to conversation list
  useEffect(() => {
    if (Platform.OS !== 'android' || !selectedConversation) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeConversationWithParamReset();
      return true;
    });
    return () => sub.remove();
  }, [selectedConversation, closeConversationWithParamReset]);

  // Android back press when a conversation row is selected deselects it
  useEffect(() => {
    if (Platform.OS !== 'android' || !selectedConversationId) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedConversationId(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedConversationId]);

  const loadChatData = useCallback(
    async (silent = false) => {
      if (!isAuthenticated) {
        setIsLoading(false);
        return;
      }

      if (!silent && !queryCache.has(CACHE_KEYS.CHAT_CONVERSATIONS)) {
        setIsLoading(true);
      }
      try {
        const convList = await chatApi.getConversations().catch(() => []);
        setConversations(convList);

        const totalUnread = convList.reduce(
          (sum, c) => sum + (c.unreadCount || 0),
          0
        );
        setUnreadMessagesCount(totalUnread);

        setSelectedConversation((prev) => {
          if (!prev) return null;
          const updated = convList.find((c) => c.id === prev.id);
          if (!updated) return prev;
          return {
            ...updated,
            otherUser:
              getOtherUserFromConversation(updated) ||
              getOtherUserFromConversation(prev) ||
              undefined,
          };
        });
      } finally {
        if (!silent) setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthenticated, setUnreadMessagesCount]
  );

  useEffect(() => {
    loadChatData(queryCache.has(CACHE_KEYS.CHAT_CONVERSATIONS));

    if (!isAuthenticated) return;
    const interval = setInterval(() => {
      loadChatData(true);
    }, 8000);

    return () => clearInterval(interval);
  }, [loadChatData, isAuthenticated]);

  const handleStartChatWithUser = useCallback(
    async (targetUser: ChatUser) => {
      const existing = conversations.find((c) => {
        const other = getOtherUserFromConversation(c);
        return (
          other?.id === targetUser.id ||
          c.participantOneId === targetUser.id ||
          c.participantTwoId === targetUser.id
        );
      });

      if (existing) {
        const enriched: ConversationItem = {
          ...existing,
          otherUser: getOtherUserFromConversation(existing) || targetUser,
        };
        openConversation(enriched);
        return;
      }

      try {
        const created = await chatApi.getOrCreateConversation(targetUser.id);
        const enriched: ConversationItem = {
          ...created,
          otherUser: getOtherUserFromConversation(created) || targetUser,
        };
        setConversations((prev) => {
          const filtered = prev.filter((c) => c.id !== enriched.id);
          return [enriched, ...filtered];
        });
        openConversation(enriched);
      } catch {}
    },
    [conversations, openConversation, setConversations]
  );

  useEffect(() => {
    const onMessagesRoute =
      pathname === '/messages' || pathname.startsWith('/messages/');
    if (!onMessagesRoute) {
      handledParamRef.current = '';
      if (selectedConversation) {
        closeConversation();
      }
      if (selectedConversationId) {
        setSelectedConversationId(null);
      }
    }
  }, [pathname, selectedConversation, selectedConversationId, closeConversation]);

  // Handle deep-link params (?conversationId=... or ?userId=...) cleanly without re-fetching on every conversations state update
  useEffect(() => {
    const onMessagesRoute =
      pathname === '/messages' || pathname.startsWith('/messages/');
    if (!isAuthenticated || !onMessagesRoute) return;

    const currentKey = `${params.conversationId || ''}::${params.userId || ''}`;
    if (!currentKey || currentKey === '::' || handledParamRef.current === currentKey) {
      return;
    }

    if (params.conversationId && conversations.length > 0) {
      const match = conversations.find((c) => c.id === params.conversationId);
      if (match) {
        handledParamRef.current = currentKey;
        openConversation(match);
      }
    } else if (params.userId) {
      const targetUserId = String(params.userId);
      const existing = conversations.find((c) => {
        const other = getOtherUserFromConversation(c);
        return (
          other?.id === targetUserId ||
          c.participantOneId === targetUserId ||
          c.participantTwoId === targetUserId
        );
      });
      if (existing) {
        handledParamRef.current = currentKey;
        openConversation(existing);
        return;
      }

      handledParamRef.current = currentKey;
      chatApi
        .getOrCreateConversation(targetUserId)
        .then((conv) => {
          openConversation(conv);
        })
        .catch(() => {
          handledParamRef.current = '';
        });
    }
  }, [
    pathname,
    params.conversationId,
    params.userId,
    isAuthenticated,
    conversations,
    openConversation,
  ]);

  const selectedConversationRef = useRef(selectedConversation);
  selectedConversationRef.current = selectedConversation;

  const handleConversationUpdated = useCallback(
    (
      conversationId: string,
      lastMessageText: string,
      lastMessageAt: string,
      senderId?: string,
      unreadDelta?: number
    ) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === conversationId);
        if (idx === -1) return prev;
        const myId = user?.id;
        const isSentByMe = Boolean(myId && senderId && senderId === myId);
        const isActiveChat = selectedConversationRef.current?.id === conversationId;

        const nextUnread = isActiveChat || isSentByMe
          ? 0
          : (prev[idx].unreadCount || 0) + (typeof unreadDelta === 'number' ? unreadDelta : 1);

        const updatedItem: ConversationItem = {
          ...prev[idx],
          lastMessageText,
          lastMessageAt,
          unreadCount: nextUnread,
        };
        const rest = prev.filter((c) => c.id !== conversationId);
        return [updatedItem, ...rest];
      });
    },
    [user?.id, setConversations]
  );

  const handleDirectDeleteConversation = useCallback(
    async (conversation: ConversationItem) => {
      const targetId = conversation.id;
      setConversations((prev) => prev.filter((c) => c.id !== targetId));
      setSelectedConversationId(null);
      if (selectedConversationRef.current?.id === targetId) {
        closeConversation();
      }
      try {
        await chatApi.deleteConversation(targetId);
      } catch {
        loadChatData(true);
      }
    },
    [setConversations, closeConversation, loadChatData]
  );

  // Real-time Socket.io update for conversations sidebar
  useEffect(() => {
    const s = initAppSocket() || getAppSocket();
    if (!s) return;

    const handleConvUpdated = (data: {
      conversationId: string;
      lastMessageText: string;
      lastMessageAt: string;
      senderId?: string;
      unreadDelta?: number;
    }) => {
      handleConversationUpdated(
        data.conversationId,
        data.lastMessageText,
        data.lastMessageAt,
        data.senderId,
        data.unreadDelta
      );
    };

    const handleConvDeleted = (data: { conversationId: string }) => {
      if (!data?.conversationId) return;
      setConversations((prev) =>
        prev.filter((c) => c.id !== data.conversationId)
      );
      if (selectedConversationRef.current?.id === data.conversationId) {
        closeConversation();
      }
    };

    s.on('conversation:updated', handleConvUpdated);
    s.on('conversation:deleted', handleConvDeleted);
    return () => {
      s.off('conversation:updated', handleConvUpdated);
      s.off('conversation:deleted', handleConvDeleted);
    };
  }, [handleConversationUpdated, closeConversation, setConversations]);

  const handleConversationMarkedRead = useCallback(
    (conversationId: string) => {
      setConversations((prev) => {
        return prev.map((c) =>
          c.id === conversationId ? { ...c, unreadCount: 0 } : c
        );
      });
    },
    [setConversations]
  );

  const totalUnreadCount = conversations.reduce(
    (sum, c) => sum + (c.unreadCount || 0),
    0
  );

  // Safely sync unread badge count to UiProvider outside setState updaters
  useEffect(() => {
    setUnreadMessagesCount(totalUnreadCount);
  }, [totalUnreadCount, setUnreadMessagesCount]);
  const isChatActive = Boolean(selectedConversation);

  // If not authenticated, render friendly AuthPromptCard instead of redirecting directly to /login
  if (!isAuthLoading && !isAuthenticated) {
    return (
      <View className="flex-1 overflow-hidden bg-white dark:bg-[#18191a]">
        <View
          style={{ paddingTop: 60, paddingBottom: BOTTOM_NAV_CLEARANCE }}
          className="flex-1 w-full max-w-[720px] mx-auto sm:border-x sm:border-[#e4e6eb] sm:dark:border-[#393a3b]">
          <AuthPromptScreen
            icon="chat_bubble"
            iconBgColor="bg-blue-50 dark:bg-blue-950/60"
            iconColor="#0866FF"
            titleBn="মেসেজ দেখতে লগইন করুন"
            titleEn="Sign in to view Messages"
            descriptionBn="আপনার কনভারসেশন ও ফ্রেন্ডদের সাথে বার্তা আদান-প্রদান করতে অ্যাকাউন্টে প্রবেশ করুন।"
            descriptionEn="Log in to your account to view conversations, send direct messages, and chat with friends."
          />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 overflow-hidden bg-white dark:bg-[#18191a]">
      <View className="flex-1 w-full max-w-[720px] mx-auto sm:border-x sm:border-[#e4e6eb] sm:dark:border-[#393a3b]">
        {/* 1. Chats / Conversations List */}
        <View
          style={{
            display: !isChatActive ? 'flex' : 'none',
            paddingTop: 60,
            paddingBottom: BOTTOM_NAV_CLEARANCE,
          }}
          className="flex-1 w-full h-full">
          <ConversationSidebar
            conversations={conversations}
            isLoading={isLoading}
            isRefreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              loadChatData(true);
            }}
            selectedId={selectedConversation?.id || null}
            selectedConversationId={selectedConversationId}
            onSelectConversation={(conv) => {
              if (selectedConversationId) {
                setSelectedConversationId(null);
                return;
              }
              openConversation(conv);
            }}
            onSelectRow={(conv) => {
              setTabSwipeLocked(true);
              setSelectedConversationId(conv.id);
            }}
            onDeselectRow={() => {
              setSelectedConversationId(null);
            }}
            onDirectDeleteConversation={handleDirectDeleteConversation}
            onStartChatWithUser={handleStartChatWithUser}
            currentUserId={user?.id}
            totalUnreadCount={totalUnreadCount}
          />
        </View>

        {/* 2. Active Chat View */}
        {isChatActive && selectedConversation ? (
          <View className="flex-1 w-full h-full">
            <ChatView
              key={selectedConversation.id}
              conversation={selectedConversation}
              onBack={closeConversationWithParamReset}
              onConversationUpdated={handleConversationUpdated}
              onConversationMarkedRead={handleConversationMarkedRead}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}
