import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Platform,
  Keyboard,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi, ComposerMode } from '@/providers/UiProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useFeed } from '@/providers/FeedProvider';
import { groupsApi } from '@/features/groups/api/groups.api';
import { AppIcon } from '@/components/ui/Icon';
import { RootOverlayPortal } from '@/components/ui/RootOverlayPortal';
import { UserAvatar } from '@/components/ui/UserAvatar';
import * as ImagePicker from 'expo-image-picker';
import {
  uploadsApi,
  UploadableImage,
  NativeUploadFile,
} from '@/features/uploads/api/uploads.api';
import { getFeelingById } from '@/features/feed/constants/feelings';
import { formatUserFacingError } from '@/lib/utils/errorUtils';
import {
  PostBackgroundOption,
  getPostBackgroundById,
} from '@/features/feed/constants/postBackgrounds';
import {
  MobileTextComposer,
  MobileDuaComposer,
  MobileBloodComposer,
  ComposerHeader,
  ComposerBottomBar,
  ComposerFeelingsModal,
  ComposerBackgroundSheetModal,
  useBloodComposerForm,
  getComposerTextBoxBounds,
} from './composer';

export function MobileComposerModal() {
  const insets = useSafeAreaInsets();
  const {
    isComposerModalOpen,
    setComposerModalOpen,
    composerInitialMode,
    composerInitialAction,
    composerEditingPost,
    setComposerEditingPost,
    composerGroupContext,
    locale,
    theme,
    setIsUploadingPost,
    triggerPostSuccess,
    showToast,
  } = useUi();
  const { user } = useAuth();
  const { createPost, updatePost } = useFeed();

  // Keyboard visibility & height tracker for Android, iOS, and Mobile Web
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const isKeyboardVisibleRef = useRef(false);
  const [containerHeight, setContainerHeight] = useState(0);
  const unadjustedHeightRef = useRef(0);
  const fullWindowHeightRef = useRef<number>(
    Platform.OS === 'android' ? Dimensions.get('window').height : 0
  );
  const scrollViewRef = useRef<any>(null);
  const currentScrollYRef = useRef(0);
  const lastScrollViewHeightRef = useRef(0);
  const scrollFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollFocusedInputIntoView = () => {
    if (Platform.OS === 'web') return;
    if (postType === 'TEXT' && mediaUrls.length === 0) return;
    const sv = scrollViewRef.current;
    if (!sv || typeof sv.measure !== 'function') return;
    const focusedInput = (TextInput as any)?.State?.currentlyFocusedInput?.();
    if (!focusedInput || typeof focusedInput.measure !== 'function') return;

    try {
      sv.measure(
        (
          _sx: number,
          _sy: number,
          _sw: number,
          scrollVisibleH: number,
          _spx: number,
          scrollPageY: number
        ) => {
          if (!scrollVisibleH || scrollVisibleH <= 0) return;
          focusedInput.measure(
            (
              _ix: number,
              _iy: number,
              _iw: number,
              inputH: number,
              _ipx: number,
              inputPageY: number
            ) => {
              const visibleBottom = scrollPageY + scrollVisibleH;
              const inputBottom = inputPageY + inputH;
              if (inputBottom > visibleBottom - 10) {
                const delta = inputBottom - visibleBottom + 12;
                const targetY = Math.max(0, currentScrollYRef.current + delta);
                sv.scrollTo?.({ y: targetY, animated: true });
              } else if (inputPageY < scrollPageY + 8) {
                const delta = scrollPageY + 8 - inputPageY;
                const targetY = Math.max(0, currentScrollYRef.current - delta);
                sv.scrollTo?.({ y: targetY, animated: true });
              }
            }
          );
        }
      );
    } catch {}
  };

  const scheduleScrollFocusedInput = (delayMs = 80) => {
    if (scrollFocusTimerRef.current) {
      clearTimeout(scrollFocusTimerRef.current);
    }
    scrollFocusTimerRef.current = setTimeout(() => {
      scrollFocusTimerRef.current = null;
      scrollFocusedInputIntoView();
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      if (scrollFocusTimerRef.current) {
        clearTimeout(scrollFocusTimerRef.current);
      }
    };
  }, []);

  const isComposerOpenRef = useRef(isComposerModalOpen);
  isComposerOpenRef.current = isComposerModalOpen;

  useEffect(() => {
    if (!isComposerModalOpen) {
      isKeyboardVisibleRef.current = false;
      setIsKeyboardVisible(false);
      setKeyboardHeight(0);
      unadjustedHeightRef.current = 0;
      lastScrollViewHeightRef.current = 0;
      currentScrollYRef.current = 0;
    } else if (Platform.OS !== 'web' && Keyboard.isVisible?.()) {
      const metrics = Keyboard.metrics?.();
      const h = metrics?.height || 0;
      isKeyboardVisibleRef.current = true;
      setIsKeyboardVisible(true);
      if (h > 0) {
        setKeyboardHeight(h);
      }
    }
  }, [isComposerModalOpen]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (
        !isComposerModalOpen ||
        typeof window === 'undefined' ||
        !(window as any).visualViewport
      ) {
        return;
      }
      const vv = (window as any).visualViewport;
      const updateFromVisualViewport = () => {
        if (vv.scale && vv.scale > 1.05) return;
        const overlap = Math.max(
          0,
          Math.round(window.innerHeight - (vv.height + (vv.offsetTop || 0)))
        );
        if (overlap > 100) {
          isKeyboardVisibleRef.current = true;
          setIsKeyboardVisible(true);
          setKeyboardHeight(overlap);
        } else {
          isKeyboardVisibleRef.current = false;
          setIsKeyboardVisible(false);
          setKeyboardHeight(0);
        }
      };
      vv.addEventListener('resize', updateFromVisualViewport);
      vv.addEventListener('scroll', updateFromVisualViewport);
      return () => {
        vv.removeEventListener('resize', updateFromVisualViewport);
        vv.removeEventListener('scroll', updateFromVisualViewport);
      };
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const screenHeight = Dimensions.get('screen').height;
      const coordHeight = e?.endCoordinates?.height || 0;
      const fromScreenY =
        typeof e?.endCoordinates?.screenY === 'number' &&
        e.endCoordinates.screenY > 0
          ? screenHeight - e.endCoordinates.screenY
          : 0;
      const measured =
        fromScreenY > 0
          ? fromScreenY
          : coordHeight + (Platform.OS === 'android' ? insets.bottom : 0);
      const nextVisible = measured > 0 || coordHeight > 0;
      isKeyboardVisibleRef.current = nextVisible;
      setIsKeyboardVisible(nextVisible);
      setKeyboardHeight(measured);
      if (isComposerOpenRef.current) {
        scheduleScrollFocusedInput(90);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      isKeyboardVisibleRef.current = false;
      setIsKeyboardVisible(false);
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [insets.bottom]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = Dimensions.addEventListener('change', ({ window: win }: { window: { height: number } }) => {
      if (
        !isKeyboardVisibleRef.current &&
        !Keyboard.isVisible?.() &&
        win.height > 0
      ) {
        fullWindowHeightRef.current = Math.max(
          fullWindowHeightRef.current,
          win.height
        );
      }
    });
    return () => {
      sub?.remove?.();
    };
  }, []);

  const baselineHeight =
    Platform.OS === 'android'
      ? Math.max(unadjustedHeightRef.current, fullWindowHeightRef.current)
      : unadjustedHeightRef.current;
  const alreadyShrunk =
    Platform.OS === 'android' && baselineHeight > 0 && containerHeight > 0
      ? Math.max(0, baselineHeight - containerHeight)
      : 0;
  const effectiveKeyboardPadding =
    keyboardHeight > 0
      ? alreadyShrunk >= 40
        ? 0
        : Math.max(0, keyboardHeight - alreadyShrunk)
      : 0;

  const isEditing = Boolean(composerEditingPost);

  // Mode & Content
  const [postType, setPostType] = useState<ComposerMode>(
    () => composerInitialMode || 'TEXT'
  );

  // Synchronously sync initial mode on modal open before any UI is rendered to prevent flashing
  const [prevModalOpen, setPrevModalOpen] = useState(false);
  if (isComposerModalOpen && !prevModalOpen) {
    setPrevModalOpen(true);
    const targetMode = composerEditingPost
      ? (composerEditingPost.type === 'BLOOD_REQUEST' ||
         Boolean(composerEditingPost.bloodRequest) ||
         Boolean(composerEditingPost.bloodRequestId))
        ? 'BLOOD_REQUEST'
        : (composerEditingPost.type === 'DUA' ||
           Boolean(composerEditingPost.dua) ||
           Boolean(composerEditingPost.duaId))
        ? 'DUA'
        : 'TEXT'
      : composerInitialMode || 'TEXT';

    if (postType !== targetMode) {
      setPostType(targetMode);
    }
  } else if (!isComposerModalOpen && prevModalOpen) {
    setPrevModalOpen(false);
  }

  const NORMAL_TEXT_MIN_HEIGHT = 80;
  const [content, setContent] = useState('');
  const [contentHeight, setContentHeight] = useState(NORMAL_TEXT_MIN_HEIGHT);
  const contentInputRef = useRef<any>(null);
  const focusContentInput = () => {
    const input = contentInputRef.current;
    if (!input) return;
    // On Android, if EditText retained JS/native focus after IME was dismissed, blur first so focus() re-opens the keyboard.
    if (
      Platform.OS !== 'web' &&
      !isKeyboardVisibleRef.current &&
      input.isFocused?.()
    ) {
      input.blur?.();
      requestAnimationFrame(() => {
        contentInputRef.current?.focus?.();
      });
      return;
    }
    input.focus?.();
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Photos & Media
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [mediaLayout, setMediaLayout] = useState<'COLLAGE' | 'SWIPE'>('COLLAGE');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [mediaContainerWidth, setMediaContainerWidth] = useState(0);
  const [swipeActiveIdx, setSwipeActiveIdx] = useState(0);

  // Styled Post Background (Facebook-like)
  const [selectedBackground, setSelectedBackground] = useState<PostBackgroundOption | null>(null);
  const [showBackgroundPicker, setShowBackgroundPicker] = useState(false);
  const [showBackgroundSheet, setShowBackgroundSheet] = useState(false);

  // Dynamic Facebook-like typography: prominent large font for short thoughts, comfortable reading font for longer posts
  const isShortText = content.length < 85 && mediaUrls.length === 0;

  const syncWebTextareaHeight = (textLen: number) => {
    if (Platform.OS !== 'web' || !contentInputRef.current) return;
    try {
      const node = contentInputRef.current;
      const textarea =
        node?.tagName === 'TEXTAREA'
          ? node
          : node?.querySelector?.('textarea') || node;
      if (textarea && textarea.style) {
        textarea.style.height = 'auto';
        const isStyledBg = selectedBackground && selectedBackground.type !== 'none';
        const short = textLen < 85 && mediaUrls.length === 0;
        const bounds = getComposerTextBoxBounds(short, mediaUrls.length > 0, true);
        const minH = isStyledBg ? 44 : bounds.minHeight;
        const measuredH = Math.max(minH, textarea.scrollHeight);
        const clampedH = isStyledBg
          ? measuredH
          : Math.min(bounds.maxHeight, measuredH);
        textarea.style.height = `${clampedH}px`;
        textarea.style.overflowY =
          !isStyledBg && measuredH > bounds.maxHeight ? 'auto' : 'hidden';
        setContentHeight(measuredH);
      }
    } catch {}
  };

  const handleContentChange = (val: string) => {
    setContent(val);
    syncWebTextareaHeight(val.length);
  };

  // Recalculate content height when photos are added or removed or background changes
  useEffect(() => {
    syncWebTextareaHeight(content.length);
  }, [mediaUrls.length, selectedBackground, content]);

  // Auto-focus input when a background is selected
  useEffect(() => {
    if (selectedBackground && selectedBackground.type !== 'none') {
      setTimeout(() => {
        focusContentInput();
      }, 50);
    }
  }, [selectedBackground]);

  // Feelings
  const [feeling, setFeeling] = useState<string | null>(null);
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);

  // Dua fields
  const [duaTitle, setDuaTitle] = useState('');
  const [duaArabicText, setDuaArabicText] = useState('');
  const [duaTransliteration, setDuaTransliteration] = useState('');
  const [duaMeaning, setDuaMeaning] = useState('');
  const [duaFadilah, setDuaFadilah] = useState('');

  // Shared blood request composer state
  const bloodForm = useBloodComposerForm(user);

  const selectedFeeling = getFeelingById(feeling);

  const wasComposerOpenRef = useRef(false);

  // Handle deep-link initial mode / action or edit post hydration when modal opens
  useEffect(() => {
    if (isComposerModalOpen) {
      wasComposerOpenRef.current = true;
      setContentHeight(NORMAL_TEXT_MIN_HEIGHT);
      if (composerEditingPost) {
        const isBlood =
          composerEditingPost.type === 'BLOOD_REQUEST' ||
          Boolean(composerEditingPost.bloodRequest) ||
          Boolean(composerEditingPost.bloodRequestId);

        const isDua =
          composerEditingPost.type === 'DUA' ||
          Boolean(composerEditingPost.dua) ||
          Boolean(composerEditingPost.duaId);

        if (isBlood) {
          setPostType('BLOOD_REQUEST');
          bloodForm.hydrate(composerEditingPost.bloodRequest);
          setContent(composerEditingPost.content || '');
        } else if (isDua) {
          setPostType('DUA');
          const duaObj = composerEditingPost.dua;
          const extractedTitle =
            duaObj?.title ||
            composerEditingPost.content?.replace(/^🌙\s*/, '') ||
            '';
          setDuaTitle(extractedTitle);
          setDuaMeaning(duaObj?.meaningBangla || duaObj?.meaning || '');
          setDuaTransliteration(duaObj?.transliteration || '');
          setDuaArabicText(duaObj?.arabicText || '');
          setDuaFadilah(duaObj?.fadilah || '');
        } else {
          setPostType('TEXT');
          setContent(composerEditingPost.content || '');
          setMediaUrls(composerEditingPost.mediaUrls || []);
          setMediaLayout(composerEditingPost.mediaLayout === 'SWIPE' ? 'SWIPE' : 'COLLAGE');
          const existingBg = getPostBackgroundById(composerEditingPost.mediaLayout);
          if (existingBg) {
            setSelectedBackground(existingBg);
            setShowBackgroundPicker(true);
          } else {
            setSelectedBackground(null);
            setShowBackgroundPicker(false);
          }
        }
        setFeeling(composerEditingPost.feeling || null);
      } else {
        if (composerInitialMode) {
          setPostType(composerInitialMode);
        }
        if (composerInitialAction === 'photo') {
          setTimeout(() => {
            handlePickImages();
          }, 300);
        } else if (composerInitialAction === 'feeling') {
          setTimeout(() => {
            setShowFeelingPicker(true);
          }, 200);
        } else if ((composerInitialMode || 'TEXT') === 'TEXT') {
          const focusTimer = setTimeout(() => {
            if (!contentInputRef.current?.isFocused?.()) {
              contentInputRef.current?.focus?.();
            }
          }, 180);
          return () => clearTimeout(focusTimer);
        }
      }
    } else if (wasComposerOpenRef.current) {
      wasComposerOpenRef.current = false;
      Keyboard.dismiss();
      setContent('');
      setContentHeight(NORMAL_TEXT_MIN_HEIGHT);
      setMediaUrls([]);
      setMediaLayout('COLLAGE');
      setSelectedBackground(null);
      setShowBackgroundPicker(false);
      setShowBackgroundSheet(false);
      setFeeling(null);
      setShowFeelingPicker(false);
      setDuaTitle('');
      setDuaArabicText('');
      setDuaTransliteration('');
      setDuaMeaning('');
      setDuaFadilah('');
      bloodForm.reset();
      setErrorMessage(null);
      setPostType('TEXT');
    }
  }, [
    isComposerModalOpen,
    composerEditingPost,
    composerInitialMode,
    composerInitialAction,
  ]);

  if (!isComposerModalOpen) return null;

  // Validation
  const isPostValid =
    postType === 'TEXT'
      ? content.trim().length > 0 || mediaUrls.length > 0
      : postType === 'DUA'
        ? duaMeaning.trim().length > 0
        : bloodForm.isValid;

  const resetForm = () => {
    setContent('');
    setContentHeight(NORMAL_TEXT_MIN_HEIGHT);
    setMediaUrls([]);
    setMediaLayout('COLLAGE');
    setSelectedBackground(null);
    setShowBackgroundPicker(false);
    setShowBackgroundSheet(false);
    setFeeling(null);
    setShowFeelingPicker(false);
    setDuaTitle('');
    setDuaArabicText('');
    setDuaTransliteration('');
    setDuaMeaning('');
    setDuaFadilah('');
    bloodForm.reset();
    setErrorMessage(null);
    setPostType('TEXT');
    setComposerEditingPost(null);
  };

  const handleClose = () => {
    Keyboard.dismiss();
    resetForm();
    setComposerModalOpen(false);
  };

  // Image Upload Handler
  const uploadFiles = async (files: UploadableImage[]) => {
    if (mediaUrls.length + files.length > 10) {
      setErrorMessage(
        locale === 'bn'
          ? 'সর্বোচ্চ ১০টি ছবি যুক্ত করা যাবে।'
          : 'You can attach a maximum of 10 photos.'
      );
      return;
    }

    setIsUploadingMedia(true);
    setErrorMessage(null);

    try {
      const newUrls = await uploadsApi.uploadMultipleImages(files);
      if (newUrls.length > 0) {
        setMediaUrls((prev) => [...prev, ...newUrls]);
      } else {
        setErrorMessage(
          locale === 'bn'
            ? 'ছবি আপলোড করা সম্ভব হয়নি।'
            : 'Failed to upload images.'
        );
      }
    } catch (err: any) {
      setErrorMessage(
        formatUserFacingError(
          err,
          locale === 'bn'
            ? 'ছবি আপলোড করতে ব্যর্থ হয়েছে।'
            : 'Failed to upload photos.',
          locale
        )
      );
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handlePickImages = async () => {
    setSelectedBackground(null);
    setShowBackgroundPicker(false);
    setShowBackgroundSheet(false);

    // 1. Web File Input Fallback
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/webp,image/gif';
      input.multiple = true;
      input.onchange = async (e: any) => {
        const files = e.target?.files;
        if (!files || files.length === 0) return;
        await uploadFiles(Array.from(files));
      };
      input.click();
      return;
    }

    // 2. Native Mobile Gallery Picker (Android & iOS)
    try {
      let hasPermission = true;
      try {
        const permStatus = await ImagePicker.getMediaLibraryPermissionsAsync();
        if (!permStatus.granted && permStatus.canAskAgain) {
          const reqStatus = await ImagePicker.requestMediaLibraryPermissionsAsync();
          hasPermission = reqStatus.granted;
        } else if (permStatus.granted) {
          hasPermission = true;
        } else {
          hasPermission = Platform.OS === 'android';
        }
      } catch {
        hasPermission = Platform.OS === 'android';
      }

      if (!hasPermission && Platform.OS !== 'android') {
        setErrorMessage(
          locale === 'bn'
            ? 'গ্যালারি থেকে ছবি নির্বাচন করতে পারমিশন প্রয়োজন।'
            : 'Permission is required to select photos from gallery.'
        );
        return;
      }

      const remainingCount = Math.max(1, 10 - mediaUrls.length);

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remainingCount,
        quality: 0.85,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const nativeFiles: NativeUploadFile[] = result.assets.map((asset, idx) => {
        let mimeType = (asset.mimeType || '').toLowerCase().trim();
        let ext = 'jpg';
        if (mimeType.startsWith('image/')) {
          const subtype = mimeType.replace('image/', '').split(';')[0].trim();
          ext = subtype === 'jpeg' ? 'jpg' : subtype;
        } else if (asset.uri) {
          const cleanUri = asset.uri.split('?')[0];
          const uriExt = cleanUri.split('.').pop()?.toLowerCase();
          if (uriExt && /^(jpg|jpeg|png|webp|gif|svg|heic|heif|avif|bmp|tiff|ico)$/.test(uriExt)) {
            ext = uriExt === 'jpeg' ? 'jpg' : uriExt;
          }
        }

        const filename =
          asset.fileName ||
          `photo_${Date.now()}_${idx}.${ext}`;

        return {
          uri: asset.uri,
          name: filename,
          type: mimeType || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
        };
      });

      await uploadFiles(nativeFiles);
    } catch (err: any) {
      setErrorMessage(
        formatUserFacingError(
          err,
          locale === 'bn'
            ? 'গ্যালারি ওপেন করতে ব্যর্থ হয়েছে।'
            : 'Failed to launch photo gallery.',
          locale
        )
      );
    }
  };

  const removeMediaUrl = (index: number) => {
    setMediaUrls((prev) => prev.filter((_, i) => i !== index));
  };

  // Submit Handler
  const handleSubmit = async () => {
    if (!isPostValid || isSubmitting || isUploadingMedia) return;

    // Capture snapshot of form inputs before immediate close & reset
    const pIsEditing = isEditing;
    const pEditingPost = composerEditingPost;
    const pGroupContext = composerGroupContext;
    const pType = postType;
    const pContent = content.trim();
    const pMediaUrls = [...mediaUrls];
    const pMediaLayout = mediaLayout;
    const pSelectedBackground = selectedBackground;
    const pFeeling = feeling;
    const pDuaTitle = duaTitle.trim();
    const pDuaMeaning = duaMeaning.trim();
    const pDuaTransliteration = duaTransliteration.trim();
    const pDuaFadilah = duaFadilah.trim();
    const pDuaArabicText = duaArabicText.trim();
    const pForMyself = bloodForm.forMyself;
    const pPatientName = bloodForm.effectivePatientName;
    const pBloodGroup = bloodForm.bloodGroup;
    const pUnits = bloodForm.units;
    const pHospitalName = bloodForm.hospitalName.trim();
    const pLocationValue = { ...bloodForm.locationValue };
    const pContactNumber = bloodForm.contactNumber.trim();
    const pAlternateContact = bloodForm.alternateContact.trim();
    const pNeededDate = bloodForm.neededDate;
    const pProblem = bloodForm.problem.trim();
    const pBloodNote = bloodForm.bloodNote.trim();

    // 1. Immediately close composer modal just like frontend
    setIsSubmitting(true);
    setIsUploadingPost(
      true,
      pIsEditing
        ? 'UPDATE'
        : pType === 'BLOOD_REQUEST'
        ? 'BLOOD'
        : 'STANDARD',
      pIsEditing ? null : pGroupContext?.id || null
    );
    handleClose();

    // 2. Perform upload & post creation in the background
    (async () => {
      try {
        if (pIsEditing && pEditingPost) {
          if (pType === 'DUA') {
            await updatePost(pEditingPost.id, {
              type: 'DUA',
              content: pDuaTitle ? `🌙 ${pDuaTitle}` : undefined,
              feeling: pFeeling || undefined,
              duaData: {
                title: pDuaTitle || undefined,
                meaning: pDuaMeaning,
                transliteration: pDuaTransliteration || undefined,
                fadilah: pDuaFadilah || undefined,
                arabicText: pDuaArabicText || undefined,
              },
            });
          } else if (pType === 'BLOOD_REQUEST') {
            const fullProblem = [
              pProblem,
              pBloodNote ? `Note: ${pBloodNote}` : '',
            ]
              .filter(Boolean)
              .join(' - ');

            await updatePost(pEditingPost.id, {
              type: 'BLOOD_REQUEST',
              content: pContent || (fullProblem ? `🩸 ${fullProblem}` : undefined),
              feeling: pFeeling || undefined,
              bloodRequestData: {
                patientName: pPatientName,
                forMyself: pForMyself,
                bloodGroup: pBloodGroup,
                units: Math.max(1, parseInt(pUnits, 10) || 1),
                hospitalName: pHospitalName,
                country: pLocationValue.country || 'Bangladesh',
                countryCode: pLocationValue.countryCode || 'BD',
                state: pLocationValue.state,
                city: pLocationValue.city,
                location: pLocationValue.location.trim() || pHospitalName,
                contactNumber: pContactNumber,
                alternateContact: pAlternateContact || undefined,
                neededDate: pNeededDate ? new Date(pNeededDate).toISOString() : new Date().toISOString(),
                problem: pProblem || undefined,
                note: pBloodNote || undefined,
              },
            });
          } else {
            await updatePost(pEditingPost.id, {
              type: 'TEXT',
              content: pContent || undefined,
              feeling: pFeeling || undefined,
              mediaUrls: pMediaUrls,
              mediaLayout:
                pMediaUrls.length > 1
                  ? pMediaLayout
                  : pSelectedBackground && pSelectedBackground.type !== 'none'
                    ? `BG:${pSelectedBackground.id}`
                    : 'COLLAGE',
            });
          }
        } else if (pType === 'TEXT') {
          const textPayload = {
            type: 'TEXT' as const,
            content: pContent || undefined,
            mediaUrls: pMediaUrls.length > 0 ? pMediaUrls : undefined,
            mediaLayout:
              pMediaUrls.length > 1
                ? pMediaLayout
                : pSelectedBackground && pSelectedBackground.type !== 'none'
                  ? `BG:${pSelectedBackground.id}`
                  : 'COLLAGE',
            feeling: pFeeling || undefined,
            visibility: 'PUBLIC' as const,
            status: 'PUBLISHED' as const,
          };
          if (pGroupContext?.id) {
            await groupsApi.createGroupPost(pGroupContext.id, textPayload);
          } else {
            await createPost(textPayload);
          }
        } else if (pType === 'DUA') {
          const duaPayload = {
            type: 'DUA' as const,
            content: pDuaTitle ? `🌙 ${pDuaTitle}` : undefined,
            feeling: pFeeling || undefined,
            visibility: 'PUBLIC' as const,
            status: 'PUBLISHED' as const,
            duaData: {
              title: pDuaTitle || undefined,
              meaning: pDuaMeaning,
              transliteration: pDuaTransliteration || undefined,
              fadilah: pDuaFadilah || undefined,
              arabicText: pDuaArabicText || undefined,
            },
          };
          if (pGroupContext?.id) {
            await groupsApi.createGroupPost(pGroupContext.id, duaPayload);
          } else {
            await createPost(duaPayload);
          }
        } else if (pType === 'BLOOD_REQUEST') {
          const fullProblem = [
            pProblem,
            pBloodNote ? `Note: ${pBloodNote}` : '',
          ]
            .filter(Boolean)
            .join(' - ');

          const bloodPayload = {
            type: 'BLOOD_REQUEST' as const,
            content: pContent || (fullProblem ? `🩸 ${fullProblem}` : undefined),
            feeling: pFeeling || undefined,
            visibility: 'PUBLIC' as const,
            status: 'PUBLISHED' as const,
            bloodRequestData: {
              patientName: pPatientName,
              forMyself: pForMyself,
              bloodGroup: pBloodGroup,
              units: Math.max(1, parseInt(pUnits, 10) || 1),
              hospitalName: pHospitalName,
              country: pLocationValue.country || 'Bangladesh',
              countryCode: pLocationValue.countryCode || 'BD',
              state: pLocationValue.state,
              city: pLocationValue.city,
              location: pLocationValue.location.trim() || pHospitalName,
              contactNumber: pContactNumber,
              alternateContact: pAlternateContact || undefined,
              neededDate: pNeededDate ? new Date(pNeededDate).toISOString() : new Date().toISOString(),
              problem: pProblem || undefined,
              note: pBloodNote || undefined,
            },
          };
          if (pGroupContext?.id) {
            await groupsApi.createGroupPost(pGroupContext.id, bloodPayload);
          } else {
            await createPost(bloodPayload);
          }
        }

        // Trigger success animation on bottom nav bar
        triggerPostSuccess();
        if (pIsEditing) {
          showToast({
            message:
              locale === 'bn'
                ? 'পোস্টটি সফলভাবে আপডেট করা হয়েছে!'
                : 'Post updated successfully!',
            type: 'success',
          });
        }
      } catch (err: any) {
        setIsUploadingPost(false);
        const msg = formatUserFacingError(
          err,
          locale === 'bn'
            ? pIsEditing
              ? 'পোস্টটি আপডেট করা সম্ভব হয়নি।'
              : 'পোস্টটি প্রকাশ করা সম্ভব হয়নি।'
            : pIsEditing
            ? 'Failed to update post. Please try again.'
            : 'Failed to create post. Please try again.',
          locale
        );
        console.error('Failed to create post in background:', err);
        showToast({
          message: msg,
          type: 'error',
        });
      } finally {
        setIsSubmitting(false);
      }
    })();
  };

  const shouldAutoFocusText =
    isComposerModalOpen &&
    !isEditing &&
    postType === 'TEXT' &&
    composerInitialAction !== 'photo' &&
    composerInitialAction !== 'feeling';

  return (
    <RootOverlayPortal>
      <View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) {
            setContainerHeight(h);
            const kbOpen =
              isKeyboardVisibleRef.current ||
              (Platform.OS !== 'web' && Boolean(Keyboard.isVisible?.()));
            if (!kbOpen || h > unadjustedHeightRef.current) {
              unadjustedHeightRef.current = h;
            }
          }
        }}
        style={{
          flex: 1,
          backgroundColor: theme === 'dark' ? '#18191a' : '#ffffff',
          paddingTop: insets.top,
          paddingBottom: effectiveKeyboardPadding,
        }}
        className="flex-1 bg-white dark:bg-[#18191a]">
        {/* ────────────────── 1. TOP HEADER & MODE SELECTOR ────────────────── */}
        <ComposerHeader
          isEditing={isEditing}
          postType={postType}
          onChangePostType={(type) => {
            setPostType(type);
            setErrorMessage(null);
            currentScrollYRef.current = 0;
            scrollViewRef.current?.scrollTo?.({ y: 0, animated: false });
          }}
          isPostValid={isPostValid}
          isSubmitting={isSubmitting}
          isUploadingMedia={isUploadingMedia}
          onClose={handleClose}
          onSubmit={handleSubmit}
          theme={theme}
          locale={locale}
        />

        {/* ────────────────── 2. SCROLLABLE WRITING CANVAS ────────────────── */}
        <ScrollView
          ref={scrollViewRef}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            const prevH = lastScrollViewHeightRef.current;
            lastScrollViewHeightRef.current = h;
            if (isKeyboardVisibleRef.current && prevH > 0 && h < prevH - 20) {
              requestAnimationFrame(() => {
                scrollFocusedInputIntoView();
              });
            }
          }}
          onScroll={(e) => {
            currentScrollYRef.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          className="flex-1 px-4"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: 14,
            paddingBottom: 12,
          }}
          keyboardShouldPersistTaps="handled">
          {/* Error Message */}
          {errorMessage && (
            <View className="mb-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-900/50 px-3.5 py-2.5 flex-row items-center gap-2">
              <AppIcon android="info" size={16} color="#e11d48" />
              <Text className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex-1">
                {errorMessage}
              </Text>
            </View>
          )}

          {/* User Identity & Feeling Badge Row + Inline Style Button */}
          <View className="flex-row items-center justify-between gap-2 mb-4">
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              <UserAvatar
                avatarUrl={user?.avatarUrl || (user as any)?.avatar}
                name={user?.name || 'PeaceTweet User'}
                size="md"
              />
              <View className="flex-1 min-w-0">
                <Text
                  numberOfLines={1}
                  className="text-[15.5px] font-bold text-[#050505] dark:text-[#e4e6eb]">
                  {user?.name || 'PeaceTweet User'}
                </Text>
                <View className="flex-row items-center gap-1.5 mt-0.5 flex-wrap">
                  {composerGroupContext && !isEditing ? (
                    <View className="flex-row items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200/60 dark:border-emerald-800/60 max-w-[190px]">
                      <AppIcon android="groups" size={12} color="#059669" />
                      <Text
                        numberOfLines={1}
                        className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                      >
                        {composerGroupContext.name}
                      </Text>
                    </View>
                  ) : (
                    <View className="flex-row items-center gap-1 bg-primary-50 dark:bg-primary-950/60 px-2 py-0.5 rounded-full border border-primary-200/50 dark:border-primary-900/50">
                      <AppIcon android="public" size={12} color="#1054be" />
                      <Text className="text-[11.5px] font-semibold text-primary-700 dark:text-primary-300">
                        Public
                      </Text>
                    </View>
                  )}

                  {selectedFeeling && (
                    <View className="flex-row items-center gap-1 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200/60 dark:border-amber-900/60">
                      <Text className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        {selectedFeeling.emoji}{' '}
                        {locale === 'bn'
                          ? selectedFeeling.labelBn
                          : selectedFeeling.label}
                      </Text>
                      <Pressable
                        onPress={() => setFeeling(null)}
                        className="ml-0.5 p-0.5 active:opacity-60">
                        <AppIcon
                          android="close"
                          ios="xmark"
                          size={10}
                          color="#b45309"
                        />
                      </Pressable>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {postType === 'TEXT' &&
              mediaUrls.length === 0 &&
              !(selectedBackground && selectedBackground.type !== 'none') && (
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setShowBackgroundSheet(true);
                  }}
                  className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-50 dark:bg-purple-950/60 border border-purple-200/80 dark:border-purple-800 active:scale-95 shrink-0"
                  hitSlop={6}
                  accessibilityLabel="Choose background style"
                >
                  <View className="h-3.5 w-3.5 rounded-full items-center justify-center bg-[#8b5cf6]">
                    <Text className="text-[9px] font-black text-white leading-none">Aa</Text>
                  </View>
                  <Text className="text-[11px] font-bold text-purple-700 dark:text-purple-300">
                    {locale === 'bn' ? 'স্টাইল' : 'Style'}
                  </Text>
                  <AppIcon android="expand_more" ios="chevron.down" size={13} color="#7c3aed" />
                </Pressable>
              )}
          </View>

          {/* ────────────── MODE 1: REFLECTION / TEXT ────────────── */}
          {postType === 'TEXT' && (
            <MobileTextComposer
              content={content}
              onChangeContent={handleContentChange}
              contentHeight={contentHeight}
              onContentSizeChangeHeight={(h) =>
                setContentHeight(
                  Math.max(
                    selectedBackground && selectedBackground.type !== 'none'
                      ? 44
                      : mediaUrls.length > 0
                      ? 44
                      : NORMAL_TEXT_MIN_HEIGHT,
                    Math.ceil(h) + (Platform.OS === 'web' ? 0 : 8)
                  )
                )
              }
              contentInputRef={contentInputRef}
              autoFocus={shouldAutoFocusText}
              onFocusInput={focusContentInput}
              isShortText={isShortText}
              theme={theme}
              locale={locale}
              selectedBackground={selectedBackground}
              onClearBackground={() => {
                setSelectedBackground(null);
                setShowBackgroundPicker(false);
              }}
              onOpenBackgroundSheet={() => {
                Keyboard.dismiss();
                setShowBackgroundSheet(true);
              }}
              mediaUrls={mediaUrls}
              mediaLayout={mediaLayout}
              onChangeMediaLayout={setMediaLayout}
              onRemoveMediaUrl={removeMediaUrl}
              mediaContainerWidth={mediaContainerWidth}
              setMediaContainerWidth={setMediaContainerWidth}
              swipeActiveIdx={swipeActiveIdx}
              setSwipeActiveIdx={setSwipeActiveIdx}
            />
          )}

          {/* ────────────── MODE 2: DUA ────────────── */}
          {postType === 'DUA' && (
            <MobileDuaComposer
              duaTitle={duaTitle}
              onChangeDuaTitle={setDuaTitle}
              duaMeaning={duaMeaning}
              onChangeDuaMeaning={setDuaMeaning}
              duaTransliteration={duaTransliteration}
              onChangeDuaTransliteration={setDuaTransliteration}
              duaArabicText={duaArabicText}
              onChangeDuaArabicText={setDuaArabicText}
              duaFadilah={duaFadilah}
              onChangeDuaFadilah={setDuaFadilah}
              theme={theme}
              locale={locale}
              onInputFocus={() => scheduleScrollFocusedInput(70)}
            />
          )}

          {/* ────────────── MODE 3: BLOOD REQUEST ────────────── */}
          {postType === 'BLOOD_REQUEST' && (
            <MobileBloodComposer
              {...bloodForm.composerProps}
              user={user}
              theme={theme}
              locale={locale}
              onInputFocus={() => scheduleScrollFocusedInput(70)}
            />
          )}
        </ScrollView>

        {/* ────────────────── 3. BOTTOM DOCK (KEYBOARD AWARE + STYLE PICKER + TOOLBAR + ENDPOINT BAR) ────────────────── */}
        <ComposerBottomBar
          postType={postType}
          mediaUrls={mediaUrls}
          selectedBackground={selectedBackground}
          onSelectBackground={setSelectedBackground}
          showBackgroundPicker={showBackgroundPicker}
          onToggleBackgroundPicker={() => setShowBackgroundPicker((prev) => !prev)}
          onOpenBackgroundSheet={() => {
            Keyboard.dismiss();
            setShowBackgroundSheet(true);
          }}
          onPickImages={handlePickImages}
          isUploadingMedia={isUploadingMedia}
          selectedFeeling={selectedFeeling}
          onOpenFeelingPicker={() => setShowFeelingPicker(true)}
          contentLength={content.length}
          keyboardHeight={keyboardHeight}
          isKeyboardVisible={isKeyboardVisible}
          insetsBottom={insets.bottom}
          theme={theme}
          locale={locale}
          onFocusInput={focusContentInput}
        />

        {/* ────────────────── 4. FEELINGS CENTERED MODAL DIALOGUE ────────────────── */}
        <ComposerFeelingsModal
          visible={showFeelingPicker}
          onClose={() => setShowFeelingPicker(false)}
          selectedFeelingId={feeling}
          onSelectFeeling={setFeeling}
          theme={theme}
          locale={locale}
        />

        {/* ────────────────── 5. BACKGROUND STYLE BOTTOM SHEET SLICE ────────────────── */}
        <ComposerBackgroundSheetModal
          visible={showBackgroundSheet}
          onClose={() => setShowBackgroundSheet(false)}
          selectedBackground={selectedBackground}
          onSelectBackground={(bg) => {
            setSelectedBackground(bg);
            if (!bg) {
              setShowBackgroundPicker(false);
            }
          }}
          theme={theme}
          locale={locale}
        />
      </View>
    </RootOverlayPortal>
  );
}
