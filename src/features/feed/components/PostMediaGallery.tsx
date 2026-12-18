import React, { memo, useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  LayoutChangeEvent,
  Platform,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { Image as ExpoImage } from 'expo-image';
import { router } from 'expo-router';
import { FeedItem } from '@/features/feed/types/feed.types';
import { normalizeMediaUrl } from '@/features/uploads/api/uploads.api';
import { queryCache } from '@/lib/cache/queryCache';
import { imageRatioCache } from '@/lib/cache/imageRatioCache';
import { useUi } from '@/providers/UiProvider';

/* Single Post Image – adapts dynamically to natural aspect ratio (auto height */
/* with max-height cap), avoiding horizontal or vertical photo crops in feed. */

export const SingleFeedImage = memo(function SingleFeedImage({
  uri,
  onPress,
}: {
  uri: string;
  onPress: () => void;
}) {
  const [aspectRatio, setAspectRatio] = useState<number>(
    () => imageRatioCache.get(uri) || 4 / 3
  );

  useEffect(() => {
    const cached = imageRatioCache.get(uri);
    if (cached) {
      setAspectRatio(cached);
    }
  }, [uri]);

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      className="w-full overflow-hidden active:opacity-95 bg-[#e4e6eb] dark:bg-[#3a3b3c]"
    >
      <ExpoImage
        source={{ uri }}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={uri}
        transition={0}
        onLoad={(e: any) => {
          const src = e?.source;
          const nw = src?.width;
          const nh = src?.height;
          if (nw > 0 && nh > 0) {
            const r = nw / nh;
            imageRatioCache.set(uri, r);
            setAspectRatio((prev) => (Math.abs(prev - r) > 0.02 ? r : prev));
          }
        }}
        style={{
          width: '100%',
          aspectRatio,
        }}
      />
    </Pressable>
  );
});

/* Media gallery (COLLAGE / SWIPE) – shows every photo attached to the post    */

export interface PostMediaGalleryProps {
  post?: FeedItem;
  urls?: string[];
  layout?: 'COLLAGE' | 'SWIPE' | string | null;
  onOpenPhoto?: (url: string) => void;
}

export const PostMediaGallery = memo(function PostMediaGallery({
  post,
  urls,
  layout,
  onOpenPhoto,
}: PostMediaGalleryProps) {
  const { setTabSwipeLocked } = useUi();
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [slideRatios, setSlideRatios] = useState<Record<string, number>>({});
  const scrollLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const carouselRef = useRef<React.ElementRef<typeof GHScrollView>>(null);
  const dragStartIndexRef = useRef(0);

  const list = (urls || [])
    .filter((u) => typeof u === 'string' && u.trim().length > 0)
    .map((u) => normalizeMediaUrl(u));

  const lockTabs = useCallback(() => {
    if (scrollLockTimerRef.current) {
      clearTimeout(scrollLockTimerRef.current);
      scrollLockTimerRef.current = null;
    }
    setTabSwipeLocked(true);
  }, [setTabSwipeLocked]);

  const unlockTabs = useCallback(() => {
    if (scrollLockTimerRef.current) {
      clearTimeout(scrollLockTimerRef.current);
    }
    // Small delay prevents outer tab pager from catching tail-end touch release
    scrollLockTimerRef.current = setTimeout(() => {
      scrollLockTimerRef.current = null;
      setTabSwipeLocked(false);
    }, 80);
  }, [setTabSwipeLocked]);

  useEffect(() => {
    setActiveIndex(0);
  }, [post?.id, urls?.length]);

  useEffect(() => {
    return () => {
      if (scrollLockTimerRef.current) {
        clearTimeout(scrollLockTimerRef.current);
      }
      setTabSwipeLocked(false);
    };
  }, [setTabSwipeLocked]);

  if (list.length === 0) return null;

  const onLayout = (e: LayoutChangeEvent) => {
    const nextWidth = Math.round(e.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== width) {
      setWidth(nextWidth);
    }
  };

  const handlePressPhoto = (uri: string) => {
    if (onOpenPhoto) {
      onOpenPhoto(uri);
    } else if (post?.id) {
      queryCache.set(`post:detail:${post.id}`, post);
      router.push(`/post/${post.id}` as any);
    }
  };

  const handleCarouselScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIdx = Math.min(
      list.length - 1,
      Math.max(0, Math.round(offsetX / width))
    );
    if (nextIdx !== activeIndex) {
      setActiveIndex(nextIdx);
    }
  };

  const handleCarouselScrollBeginDrag = (
    e: NativeSyntheticEvent<NativeScrollEvent>
  ) => {
    lockTabs();
    if (width > 0) {
      dragStartIndexRef.current = Math.min(
        list.length - 1,
        Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))
      );
    } else {
      dragStartIndexRef.current = activeIndex;
    }
  };

  const handleCarouselScrollEndDrag = (
    e: NativeSyntheticEvent<NativeScrollEvent>
  ) => {
    unlockTabs();
    if (width <= 0) return;
    const startIdx = dragStartIndexRef.current;
    const currentX = e.nativeEvent.contentOffset.x;
    const deltaX = currentX - startIdx * width;
    const vx = e.nativeEvent.velocity?.x ?? 0;
    const threshold = width * 0.3;

    let targetIdx = startIdx;
    if (deltaX >= threshold || (deltaX > 16 && Math.abs(vx) > 0.2)) {
      targetIdx = Math.min(list.length - 1, startIdx + 1);
    } else if (deltaX <= -threshold || (deltaX < -16 && Math.abs(vx) > 0.2)) {
      targetIdx = Math.max(0, startIdx - 1);
    }

    if (targetIdx !== activeIndex) {
      setActiveIndex(targetIdx);
    }
    carouselRef.current?.scrollTo({
      x: targetIdx * width,
      animated: true,
    });
  };

  if (layout === 'SWIPE' && list.length > 1) {
    const activeUri = list[activeIndex] || list[0];
    const currentRatio =
      slideRatios[activeUri] ||
      imageRatioCache.get(activeUri) ||
      imageRatioCache.get(list[0]) ||
      1;
    const slideHeight =
      width > 0 ? Math.max(180, Math.round(width / currentRatio)) : 320;

    return (
      <View
        onLayout={onLayout}
        onTouchStart={lockTabs}
        onTouchEnd={unlockTabs}
        onTouchCancel={unlockTabs}
        className="w-full overflow-hidden relative bg-[#e4e6eb] dark:bg-[#3a3b3c]"
      >
        {width > 0 ? (
          <GHScrollView
            ref={carouselRef}
            horizontal
            pagingEnabled={Platform.OS === 'web'}
            snapToInterval={width}
            snapToAlignment="start"
            disableIntervalMomentum
            nestedScrollEnabled
            directionalLockEnabled
            disallowInterruption
            bounces={false}
            overScrollMode="never"
            decelerationRate="fast"
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={handleCarouselScrollBeginDrag}
            onScroll={handleCarouselScroll}
            onScrollEndDrag={handleCarouselScrollEndDrag}
            onMomentumScrollEnd={(e) => {
              handleCarouselScroll(e);
              unlockTabs();
            }}
          >
            {list.map((uri, i) => (
              <View
                key={`${uri}-${i}`}
                style={{ width, height: slideHeight }}
              >
                <ExpoImage
                  source={{ uri }}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                  recyclingKey={`${uri}-${i}`}
                  transition={0}
                  onLoad={(e: any) => {
                    const src = e?.source;
                    const nw = src?.width;
                    const nh = src?.height;
                    if (nw > 0 && nh > 0) {
                      const r = nw / nh;
                      imageRatioCache.set(uri, r);
                      setSlideRatios((prev) =>
                        prev[uri] && Math.abs(prev[uri] - r) <= 0.02
                          ? prev
                          : { ...prev, [uri]: r }
                      );
                    }
                  }}
                  style={{ width, height: slideHeight }}
                />
              </View>
            ))}
          </GHScrollView>
        ) : (
          <View style={{ width: '100%', aspectRatio: currentRatio }} />
        )}
        <View
          pointerEvents="none"
          className="absolute right-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-0.5"
        >
          <Text className="text-[11px] font-bold text-white">
            {activeIndex + 1} / {list.length}
          </Text>
        </View>
      </View>
    );
  }

  if (list.length === 1) {
    return (
      <SingleFeedImage
        uri={list[0]}
        onPress={() => handlePressPhoto(list[0])}
      />
    );
  }

  if (list.length === 2) {
    return (
      <View
        style={{ width: '100%' }}
        className="w-full flex-row gap-0.5 overflow-hidden"
      >
        {list.map((uri, i) => (
          <Pressable
            key={`${uri}-${i}`}
            onPress={() => handlePressPhoto(uri)}
            style={{ flex: 1 }}
            className="active:opacity-95 bg-[#e4e6eb] dark:bg-[#3a3b3c]"
          >
            <ExpoImage
              source={{ uri }}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={`${uri}-${i}`}
              transition={0}
              style={{ width: '100%', aspectRatio: 1 }}
            />
          </Pressable>
        ))}
      </View>
    );
  }

  const rest = list.slice(1, 4);
  const extra = list.length - 4;
  return (
    <View style={{ width: '100%' }} className="w-full gap-0.5 overflow-hidden">
      <Pressable
        onPress={() => handlePressPhoto(list[0])}
        className="active:opacity-95 bg-[#e4e6eb] dark:bg-[#3a3b3c]"
      >
        <ExpoImage
          source={{ uri: list[0] }}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={list[0]}
          transition={0}
          style={{ width: '100%', aspectRatio: 16 / 9 }}
        />
      </Pressable>
      <View className="flex-row gap-0.5">
        {rest.map((uri, i) => (
          <Pressable
            key={`${uri}-${i}`}
            onPress={() => handlePressPhoto(uri)}
            style={{ flex: 1 }}
            className="relative active:opacity-95 bg-[#e4e6eb] dark:bg-[#3a3b3c]"
          >
            <ExpoImage
              source={{ uri }}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={`${uri}-${i}`}
              transition={0}
              style={{ width: '100%', aspectRatio: 1 }}
            />
            {i === rest.length - 1 && extra > 0 ? (
              <View className="absolute inset-0 items-center justify-center bg-black/50">
                <Text className="text-xl font-black text-white">+{extra}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
});
