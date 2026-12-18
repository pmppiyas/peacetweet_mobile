import React, { memo, useState, useEffect } from 'react';
import { View, Text } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { normalizeMediaUrl } from '@/features/uploads/api/uploads.api';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface UserAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  size?: AvatarSize;
  sizePx?: number;
  isOnline?: boolean;
  showOnlineBadge?: boolean;
  frameCode?: string | null;
  className?: string;
}

const SIZE_CLASSES: Record<
  AvatarSize,
  { container: string; text: string; badge: string }
> = {
  xs: {
    container: 'h-7 w-7',
    text: 'text-[11px]',
    badge: 'h-2 w-2 border',
  },
  sm: {
    container: 'h-9 w-9',
    text: 'text-xs',
    badge: 'h-2.5 w-2.5 border-[1.5px]',
  },
  md: {
    container: 'h-10 w-10',
    text: 'text-sm',
    badge: 'h-3 w-3 border-2',
  },
  lg: {
    container: 'h-[52px] w-[52px]',
    text: 'text-[17px]',
    badge: 'h-3.5 w-3.5 border-2',
  },
  xl: {
    container: 'h-20 w-20',
    text: 'text-2xl',
    badge: 'h-4 w-4 border-2',
  },
};

export const UserAvatar = memo(function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
  sizePx,
  isOnline = false,
  showOnlineBadge = false,
  frameCode,
  className = '',
}: UserAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const resolvedAvatarUrl = normalizeMediaUrl(avatarUrl);
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const sizeConfig = SIZE_CLASSES[size];

  useEffect(() => {
    setImageFailed(false);
  }, [resolvedAvatarUrl]);

  const showImage = Boolean(resolvedAvatarUrl && !imageFailed);
  const hasEmeraldFrame =
    frameCode === 'EMERALD_AVATAR_FRAME' && Boolean(isOnline);

  return (
    <View
      style={[
        sizePx ? { width: sizePx, height: sizePx } : undefined,
        hasEmeraldFrame
          ? {
              borderWidth: 2,
              borderColor: '#10b981',
              borderRadius: 999,
              padding: 1.5,
            }
          : undefined,
      ]}
      className={`relative shrink-0 select-none ${sizePx ? '' : sizeConfig.container} ${className}`}
      pointerEvents="none">
      {showImage ? (
        <ExpoImage
          source={{ uri: resolvedAvatarUrl }}
          onError={() => setImageFailed(true)}
          style={{ width: '100%', height: '100%', borderRadius: 999 }}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={resolvedAvatarUrl || undefined}
          transition={0}
        />
      ) : (
        <View className="h-full w-full rounded-full bg-primary-100 dark:bg-primary-950/70 border border-primary-200/70 dark:border-primary-800/60 items-center justify-center select-none">
          <Text
            selectable={false}
            className={`font-bold text-primary-700 dark:text-primary-300 select-none ${sizeConfig.text}`}>
            {initial}
          </Text>
        </View>
      )}

      {showOnlineBadge && isOnline ? (
        <View
          className={`absolute bottom-0 right-0 rounded-full bg-emerald-500 border-white dark:border-[#242526] ${sizeConfig.badge}`}
        />
      ) : null}
    </View>
  );
});
