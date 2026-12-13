import { Platform } from 'react-native';
import { appStorage } from '@/lib/storage/secureStorage';

export type SoundEffectType =
  | 'tab'
  | 'post'
  | 'friendRequest'
  | 'friendAccept'
  | 'reaction'
  | 'save'
  | 'cancel'
  | 'delete'
  | 'notification'
  | 'message';

const SOUND_ENABLED_KEY = 'peacetweet_sound_enabled';

const SOUND_ASSETS: Record<SoundEffectType, any> = {
  tab: require('../../../assets/sounds/tab.wav'),
  reaction: require('../../../assets/sounds/reaction.wav'),
  post: require('../../../assets/sounds/post.wav'),
  save: require('../../../assets/sounds/save.wav'),
  delete: require('../../../assets/sounds/delete.wav'),
  notification: require('../../../assets/sounds/notification.wav'),
  message: require('../../../assets/sounds/message.wav'),
  friendRequest: require('../../../assets/sounds/friend_request.wav'),
  friendAccept: require('../../../assets/sounds/friend_accept.wav'),
  cancel: require('../../../assets/sounds/tab.wav'),
};

class MobileSoundEffectsService {
  private audioCtx: any = null;
  private soundEnabled: boolean = true;
  private nativeAudioConfigured = false;
  private nativePlayers = new Map<SoundEffectType, any>();

  constructor() {
    try {
      const stored = appStorage.getItem(SOUND_ENABLED_KEY);
      this.soundEnabled = stored !== null ? stored === 'true' : true;
    } catch {
      this.soundEnabled = true;
    }
  }

  public isEnabled(): boolean {
    return this.soundEnabled;
  }

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    try {
      appStorage.setItem(SOUND_ENABLED_KEY, String(enabled));
    } catch {}
  }

  public toggleSound(): boolean {
    this.setSoundEnabled(!this.soundEnabled);
    return this.soundEnabled;
  }

  private getWebContext(): any {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    try {
      if (!this.audioCtx) {
        const AudioContextClass =
          (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          this.audioCtx = new AudioContextClass();
        }
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private triggerHaptic(type: SoundEffectType): void {
    if (Platform.OS === 'web') return;
    try {
      const Haptics = require('expo-haptics');
      if (type === 'reaction' || type === 'save') {
        Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Light)?.catch?.(
          () => {}
        );
      } else if (type === 'post' || type === 'friendAccept') {
        Haptics.notificationAsync?.(
          Haptics.NotificationFeedbackType.Success
        )?.catch?.(() => {});
      } else if (type === 'tab') {
        Haptics.selectionAsync?.()?.catch?.(() => {});
      }
    } catch {}
  }

  private playWebEffect(type: SoundEffectType): void {
    const ctx = this.getWebContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const playTone = (
        freqStart: number,
        freqEnd: number | null,
        startOffset: number,
        dur: number,
        vol: number,
        oscType: 'sine' | 'triangle' = 'sine'
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = oscType;
        osc.frequency.setValueAtTime(freqStart, now + startOffset);
        if (freqEnd !== null) {
          osc.frequency.exponentialRampToValueAtTime(
            freqEnd,
            now + startOffset + dur
          );
        }
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.setValueAtTime(vol, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur);
      };

      switch (type) {
        case 'tab':
          playTone(800, 320, 0, 0.025, 0.06);
          break;
        case 'reaction':
          playTone(540, 180, 0, 0.05, 0.09);
          break;
        case 'post':
          playTone(330, 659.25, 0, 0.16, 0.08, 'triangle');
          playTone(1046.5, null, 0.08, 0.28, 0.11);
          playTone(1318.51, null, 0.13, 0.28, 0.07);
          break;
        case 'save':
          playTone(740, null, 0, 0.16, 0.08);
          playTone(1108.73, null, 0.04, 0.22, 0.06);
          break;
        case 'delete':
          playTone(450, 110, 0, 0.12, 0.1, 'triangle');
          playTone(160, 50, 0.02, 0.15, 0.1);
          break;
        case 'notification':
          playTone(880, null, 0, 0.14, 0.09);
          playTone(1174.66, null, 0.09, 0.24, 0.1);
          break;
        case 'message':
          playTone(659.25, null, 0, 0.11, 0.09);
          playTone(987.77, null, 0.07, 0.2, 0.09);
          break;
        case 'friendRequest':
          playTone(523.25, null, 0, 0.09, 0.09);
          playTone(783.99, null, 0.07, 0.18, 0.09);
          break;
        case 'friendAccept':
          playTone(523.25, null, 0, 0.12, 0.09);
          playTone(659.25, null, 0.07, 0.14, 0.09);
          playTone(1046.5, null, 0.14, 0.3, 0.1);
          break;
        case 'cancel':
          playTone(420, 260, 0, 0.035, 0.05);
          break;
      }
    } catch {}
  }

  private playNativeEffect(type: SoundEffectType): void {
    try {
      const ExpoAudio = require('expo-audio');
      if (!ExpoAudio?.createAudioPlayer) return;

      if (!this.nativeAudioConfigured && ExpoAudio.setAudioModeAsync) {
        this.nativeAudioConfigured = true;
        ExpoAudio.setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: 'mixWithOthers',
        }).catch(() => {});
      }

      let player = this.nativePlayers.get(type);
      if (!player) {
        player = ExpoAudio.createAudioPlayer(SOUND_ASSETS[type]);
        this.nativePlayers.set(type, player);
      }

      if (player) {
        player.volume = type === 'tab' ? 0.55 : 0.85;
        if (typeof player.seekTo === 'function') {
          Promise.resolve(player.seekTo(0))
            .then(() => {
              player.play?.();
            })
            .catch(() => {
              player.play?.();
            });
        } else {
          player.play?.();
        }
      }
    } catch {}
  }

  public play(type: SoundEffectType): void {
    this.triggerHaptic(type);
    if (!this.soundEnabled) return;

    if (Platform.OS === 'web') {
      this.playWebEffect(type);
    } else {
      this.playNativeEffect(type);
    }
  }

  public playTab(): void {
    this.play('tab');
  }
  public playReaction(): void {
    this.play('reaction');
  }
  public playPost(): void {
    this.play('post');
  }
  public playSave(): void {
    this.play('save');
  }
  public playDelete(): void {
    this.play('delete');
  }
  public playNotification(): void {
    this.play('notification');
  }
  public playMessage(): void {
    this.play('message');
  }
  public playFriendRequest(): void {
    this.play('friendRequest');
  }
  public playFriendAccept(): void {
    this.play('friendAccept');
  }
  public playCancel(): void {
    this.play('cancel');
  }
}

export const soundEffects = new MobileSoundEffectsService();
