import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi } from '@/providers/UiProvider';
import { AppIcon } from './Icon';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  subtitle?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary' | 'success';
  isLoading?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  subtitle,
  description,
  confirmText,
  cancelText,
  variant = 'danger',
  isLoading = false,
}: ConfirmDialogProps) {
  const { locale, theme } = useUi();
  const isDark = theme === 'dark';
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const [isRendered, setIsRendered] = useState(isOpen);
  const isRenderedRef = useRef(isOpen);
  isRenderedRef.current = isRendered;
  const fullHeight = windowHeight || 500;
  const fullHeightRef = useRef(fullHeight);
  fullHeightRef.current = fullHeight;
  const translateY = useRef(new Animated.Value(fullHeight)).current;
  const isClosingRef = useRef(false);

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, fullHeight],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  useEffect(() => {
    const targetH = fullHeightRef.current;
    if (isOpen) {
      setIsRendered(true);
      isClosingRef.current = false;
      translateY.setValue(targetH);
      Animated.timing(translateY, {
        toValue: 0,
        duration: 210,
        useNativeDriver: false,
      }).start();
    } else if (isRenderedRef.current && !isClosingRef.current) {
      isClosingRef.current = true;
      Animated.timing(translateY, {
        toValue: targetH,
        duration: 165,
        useNativeDriver: false,
      }).start(() => {
        isClosingRef.current = false;
        setIsRendered(false);
      });
    }
    // Only trigger slide animation when `isOpen` changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const closeWithSlideDown = (afterClose?: () => void) => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    Animated.timing(translateY, {
      toValue: fullHeight,
      duration: 175,
      useNativeDriver: false,
    }).start(() => {
      isClosingRef.current = false;
      setIsRendered(false);
      onClose();
      afterClose?.();
    });
  };

  const snapBackToTop = () => {
    if (isClosingRef.current) return;
    Animated.spring(translateY, {
      toValue: 0,
      bounciness: 4,
      useNativeDriver: false,
    }).start();
  };

  const dragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        gs.dy > 5 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onMoveShouldSetPanResponderCapture: (_, gs) =>
        gs.dy > 5 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        translateY.setValue(gs.dy > 0 ? gs.dy : 0);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 55 || gs.vy > 0.35) {
          closeWithSlideDown();
        } else {
          snapBackToTop();
        }
      },
      onPanResponderTerminate: () => {
        snapBackToTop();
      },
    })
  ).current;

  if (!isOpen && !isRendered) return null;

  const iconBgColor =
    variant === 'warning'
      ? isDark
        ? 'rgba(217, 119, 6, 0.18)'
        : '#fef3c7'
      : variant === 'success'
        ? isDark
          ? 'rgba(5, 150, 105, 0.18)'
          : '#d1fae5'
        : isDark
          ? 'rgba(8, 102, 255, 0.18)'
          : '#e7f1ff';

  const iconColor =
    variant === 'warning'
      ? '#d97706'
      : variant === 'success'
        ? '#059669'
        : isDark
          ? '#60a5fa'
          : '#0866FF';

  const isSoftPrimaryConfirm = variant === 'danger';
  const confirmBtnBg =
    variant === 'warning'
      ? '#d97706'
      : variant === 'success'
        ? '#059669'
        : isSoftPrimaryConfirm
          ? isDark
            ? 'rgba(8, 102, 255, 0.18)'
            : '#e7f1ff'
          : '#0866FF';
  const confirmBtnBorder = isSoftPrimaryConfirm
    ? isDark
      ? 'rgba(76, 151, 255, 0.35)'
      : '#c2dcff'
    : 'transparent';
  const confirmBtnTextColor = isSoftPrimaryConfirm
    ? isDark
      ? '#60a5fa'
      : '#0866FF'
    : '#ffffff';

  const androidHeaderIcon =
    variant === 'danger'
      ? 'delete'
      : variant === 'success'
        ? 'check_circle'
        : variant === 'warning'
          ? 'warning'
          : 'info';

  const iosHeaderIcon =
    variant === 'danger'
      ? 'trash'
      : variant === 'success'
        ? 'checkmark.circle'
        : variant === 'warning'
          ? 'exclamationmark.triangle.fill'
          : 'info.circle';

  const bottomPadding = Math.max(
    insets.bottom + 14,
    Platform.OS === 'ios' ? 32 : 20
  );

  return (
    <Modal
      visible={isOpen || isRendered}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={() => closeWithSlideDown()}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: 'transparent',
          justifyContent: 'flex-end',
        }}
      >
        {/* Dimmed backdrop matching PostActionMenuModal & ReportPostModal */}
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.45)',
            opacity: backdropOpacity,
          }}
        >
          <Pressable
            style={{ flex: 1, width: '100%', height: '100%' }}
            onPress={() => {
              if (!isLoading) closeWithSlideDown();
            }}
          />
        </Animated.View>

        {/* Bottom Sheet Card */}
        <Animated.View
          style={{
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            transform: [{ translateY }],
          }}
        >
          <View
            style={{
              width: '100%',
              backgroundColor: isDark ? '#242526' : '#ffffff',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              overflow: 'hidden',
              borderTopWidth: 1,
              borderColor: isDark ? '#393a3b' : '#e4e6eb',
              paddingBottom: bottomPadding,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: -4 },
              shadowOpacity: isDark ? 0.35 : 0.1,
              shadowRadius: 16,
              elevation: 20,
            }}
          >
            {/* Drag Handle */}
            <View
              {...dragPanResponder.panHandlers}
              className="w-full items-center pt-3 pb-2 select-none"
              style={{ cursor: 'grab' as any }}
            >
              <Pressable
                onPress={() => {
                  if (!isLoading) closeWithSlideDown();
                }}
                className="w-full items-center py-1 active:opacity-75"
              >
                <View
                  style={{
                    width: 44,
                    height: 5,
                    borderRadius: 999,
                    backgroundColor: isDark ? '#5a5b5c' : '#bcc0c4',
                  }}
                />
              </Pressable>
            </View>

            {/* Body */}
            <View className="px-5 pt-1">
              <View className="flex-row items-center gap-3.5">
                <View
                  style={{ backgroundColor: iconBgColor }}
                  className="h-12 w-12 items-center justify-center rounded-full shrink-0"
                >
                  <AppIcon
                    android={androidHeaderIcon}
                    ios={iosHeaderIcon}
                    size={22}
                    color={iconColor}
                  />
                </View>
                <View className="flex-1 min-w-0">
                  <Text className="text-[17px] leading-[23px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                    {title ||
                      (locale === 'bn' ? 'আপনি কি নিশ্চিত?' : 'Are you sure?')}
                  </Text>
                  <Text className="text-[13.5px] leading-[18px] text-[#65676b] dark:text-[#b0b3b8] mt-0.5">
                    {subtitle ||
                      (locale === 'bn'
                        ? 'এই কাজটি বাতিল করা যাবে না।'
                        : 'This action cannot be undone.')}
                  </Text>
                </View>
              </View>

              {description ? (
                <View className="mt-4 rounded-2xl bg-[#f0f2f5] dark:bg-[#1e1f20] px-4 py-3">
                  <Text className="text-[13.5px] leading-[20px] text-[#4b4f56] dark:text-[#b0b3b8]">
                    {description}
                  </Text>
                </View>
              ) : null}

              {/* Action Buttons */}
              <View className="mt-5 flex-row items-center gap-2.5">
                <Pressable
                  disabled={isLoading}
                  onPress={() => closeWithSlideDown()}
                  className="flex-1 items-center justify-center rounded-2xl bg-[#e6e9ef] dark:bg-[#3a3b3c] py-3.5 active:opacity-80"
                >
                  <Text className="text-[15px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                    {cancelText || (locale === 'bn' ? 'বাতিল করুন' : 'Cancel')}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={isLoading}
                  onPress={() => {
                    onConfirm();
                    closeWithSlideDown();
                  }}
                  style={{
                    backgroundColor: confirmBtnBg,
                    borderWidth: isSoftPrimaryConfirm ? 1 : 0,
                    borderColor: confirmBtnBorder,
                  }}
                  className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl py-3.5 active:opacity-85"
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color={confirmBtnTextColor} />
                  ) : (
                    <>
                      <AppIcon
                        android={variant === 'danger' ? 'delete' : 'check'}
                        ios={variant === 'danger' ? 'trash' : 'checkmark'}
                        size={17}
                        color={confirmBtnTextColor}
                      />
                      <Text
                        style={{ color: confirmBtnTextColor }}
                        className="text-[15px] font-bold"
                      >
                        {confirmText ||
                          (locale === 'bn' ? 'হ্যাঁ, নিশ্চিত করুন' : 'Confirm')}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
