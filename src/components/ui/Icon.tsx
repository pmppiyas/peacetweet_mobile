import React from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import Svg, {
  Path,
  Circle,
  Line,
  Polyline,
  Rect,
  Polygon,
} from 'react-native-svg';
import type { SymbolViewProps } from 'expo-symbols';
import type { SFSymbol } from 'sf-symbols-typescript';

export type AndroidSymbol =
  | NonNullable<Extract<SymbolViewProps['name'], { android?: string }>['android']>
  | 'chevron_down'
  | 'chevron_up'
  | 'arrow_drop_down'
  | 'arrow_drop_up'
  | 'keyboard_arrow_down'
  | 'keyboard_arrow_up'
  | 'pin_drop'
  | 'call'
  | 'cancel'
  | 'check_box'
  | 'check_box_outline_blank'
  | 'error_outline'
  | 'open_with'
  | 'crop'
  | 'zoom_in'
  | 'zoom_out'
  | 'restart_alt'
  | 'fullscreen'
  | 'link'
  | 'flag'
  | 'chat'
  | 'report'
  | 'favorite_border'
  | 'copy'
  | 'domain'
  | 'building'
  | 'local_hospital'
  | 'calendar'
  | 'calendar_today'
  | 'event'
  | 'check_circle'
  | 'calculate'
  | 'menu'
  | 'add_box'
  | 'messenger'
  | 'remove'
  | 'phone'
  | 'phone_iphone'
  | 'smartphone'
  | 'account_circle'
  | 'notes'
  | 'description'
  | 'download'
  | 'file_download'
  | 'photo_library'
  | 'volume_up';

export interface AppIconProps {
  android: AndroidSymbol;
  ios?: SFSymbol;
  size?: number;
  color?: string;
  weight?: 'regular' | 'semibold' | 'bold';
  style?: StyleProp<ViewStyle>;
  fill?: string;
  filled?: boolean;
}

const STROKE_WIDTH_MAP = {
  regular: 1.9,
  semibold: 2.2,
  bold: 2.4,
} as const;

export function AppIcon({
  android,
  size = 20,
  color = '#65676b',
  weight = 'bold',
  style,
  fill,
  filled,
}: AppIconProps) {
  const sw = STROKE_WIDTH_MAP[weight] || 2.3;
  const effectiveFill = fill || (filled ? color : 'none');

  const renderPaths = () => {
    switch (android) {
      case 'calculate':
        return (
          <>
            <Rect x="4" y="2" width="16" height="20" rx="2" />
            <Line x1="8" y1="6" x2="16" y2="6" />
            <Line x1="16" y1="14" x2="16" y2="18" />
            <Line x1="8" y1="10" x2="8" y2="10.01" />
            <Line x1="12" y1="10" x2="12" y2="10.01" />
            <Line x1="16" y1="10" x2="16" y2="10.01" />
            <Line x1="8" y1="14" x2="8" y2="14.01" />
            <Line x1="12" y1="14" x2="12" y2="14.01" />
            <Line x1="8" y1="18" x2="8" y2="18.01" />
            <Line x1="12" y1="18" x2="12" y2="18.01" />
          </>
        );

      case 'home':
        return (
          <>
            <Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
            <Path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </>
        );

      case 'bookmark':
        return (
          <Path
            fill={effectiveFill}
            d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"
          />
        );

      case 'add':
        return (
          <>
            <Path d="M5 12h14" />
            <Path d="M12 5v14" />
          </>
        );

      case 'remove':
        return <Line x1="5" y1="12" x2="19" y2="12" />;

      case 'chat':
      case 'chat_bubble':
        return <Path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />;

      case 'feedback':
        return (
          <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        );

      case 'notifications':
        return (
          <>
            <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <Path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </>
        );

      case 'notifications_off':
        return (
          <>
            <Path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
            <Path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
            <Path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            <Path d="m2 2 20 20" />
          </>
        );

      case 'search':
        return (
          <>
            <Circle cx="11" cy="11" r="8" />
            <Path d="m21 21-4.3-4.3" />
          </>
        );

      case 'close':
        return (
          <>
            <Path d="M18 6 6 18" />
            <Path d="m6 6 12 12" />
          </>
        );

      case 'arrow_back':
        return (
          <>
            <Path d="m12 19-7-7 7-7" />
            <Path d="M19 12H5" />
          </>
        );

      case 'arrow_forward':
        return (
          <>
            <Path d="M5 12h14" />
            <Path d="m12 5 7 7-7 7" />
          </>
        );

      case 'chevron_left':
        return <Path d="m15 18-6-6 6-6" />;

      case 'article':
        return (
          <>
            <Path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <Path d="M14 2v4a2 2 0 0 0 2 2h4" />
            <Path d="M10 9H8" />
            <Path d="M16 13H8" />
            <Path d="M16 17H8" />
          </>
        );

      case 'notes':
      case 'description':
        return (
          <>
            <Line x1="7" y1="7" x2="17" y2="7" />
            <Line x1="7" y1="12" x2="17" y2="12" />
            <Line x1="7" y1="17" x2="13" y2="17" />
          </>
        );

      case 'chevron_right':
        return <Path d="m9 18 6-6-6-6" />;

      case 'favorite':
        return (
          <Path
            fill={effectiveFill}
            d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
          />
        );

      case 'favorite_border':
        return (
          <Path
            fill="none"
            d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
          />
        );

      case 'share':
        return (
          <>
            <Circle cx="18" cy="5" r="2.5" fill={color} />
            <Circle cx="6" cy="12" r="2.5" fill={color} />
            <Circle cx="18" cy="19" r="2.5" fill={color} />
            <Line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
            <Line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
          </>
        );

      case 'download':
      case 'file_download':
        return (
          <>
            <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <Polyline points="7 10 12 15 17 10" />
            <Line x1="12" y1="15" x2="12" y2="3" />
          </>
        );

      case 'link':
        return (
          <>
            <Path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <Path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </>
        );

      case 'flag':
      case 'report':
        return (
          <>
            <Path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
            <Line x1="4" y1="22" x2="4" y2="15" />
          </>
        );

      case 'delete':
        return (
          <>
            <Path d="M3 6h18" />
            <Path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
            <Path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            <Line x1="10" y1="11" x2="10" y2="17" />
            <Line x1="14" y1="11" x2="14" y2="17" />
          </>
        );

      case 'edit':
        return (
          <>
            <Path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            <Path d="m15 5 4 4" />
          </>
        );

      case 'send':
        return (
          <>
            <Path d="m22 2-7 20-4-9-9-4Z" />
            <Path d="M22 2 11 13" />
          </>
        );

      case 'attach_file':
        return (
          <Path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
        );

      case 'sentiment_satisfied':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Path d="M8 14s1.5 2 4 2 4-2 4-2" />
            <Line x1="9" y1="9" x2="9.01" y2="9" />
            <Line x1="15" y1="9" x2="15.01" y2="9" />
          </>
        );

      case 'image':
      case 'photo_library':
        return (
          <>
            <Rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
            <Circle cx="9" cy="9" r="2" />
            <Path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
          </>
        );

      case 'photo_camera':
        return (
          <>
            <Path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <Circle cx="12" cy="13" r="3" />
          </>
        );

      case 'menu':
        return (
          <>
            <Line x1="3" y1="6" x2="21" y2="6" />
            <Line x1="3" y1="12" x2="21" y2="12" />
            <Line x1="3" y1="18" x2="21" y2="18" />
          </>
        );

      case 'add_box':
        return (
          <>
            <Rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
            <Line x1="12" y1="8" x2="12" y2="16" />
            <Line x1="8" y1="12" x2="16" y2="12" />
          </>
        );

      case 'messenger':
        return (
          <>
            <Path d="M12 3C6.8 3 2.5 6.9 2.5 11.8c0 2.7 1.3 5.2 3.4 6.8l-.8 3.4 3.7-1.5c1 .4 2.1.6 3.2.6 5.3 0 9.5-3.9 9.5-8.8S17.2 3 12 3z" />
            <Polygon
              points="13 7.5 7.5 13 11 13 10 16.5 15.5 11 12 11 13 7.5"
              fill={color}
              stroke="none"
            />
          </>
        );

      case 'menu_book':
        return (
          <>
            <Path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <Path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </>
        );

      case 'layers':
        return (
          <>
            <Polygon points="12 2 2 7 12 12 22 7 12 2" />
            <Polyline points="2 17 12 22 22 17" />
            <Polyline points="2 12 12 17 22 12" />
          </>
        );

      case 'person':
        return (
          <>
            <Path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <Circle cx="12" cy="7" r="4" />
          </>
        );

      case 'account_circle':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Circle cx="12" cy="10" r="3" />
            <Path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662" />
          </>
        );

      case 'person_add':
        return (
          <>
            <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <Circle cx="9" cy="7" r="4" />
            <Line x1="19" y1="8" x2="19" y2="14" />
            <Line x1="22" y1="11" x2="16" y2="11" />
          </>
        );

      case 'how_to_reg':
        return (
          <>
            <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <Circle cx="9" cy="7" r="4" />
            <Polyline points="16 11 18 13 22 9" />
          </>
        );

      case 'person_off':
      case 'person_search':
        return (
          <>
            <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <Circle cx="9" cy="7" r="4" />
            <Line x1="17" y1="8" x2="22" y2="13" />
            <Line x1="22" y1="8" x2="17" y2="13" />
          </>
        );

      case 'group':
      case 'groups':
        return (
          <>
            <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <Circle cx="9" cy="7" r="4" />
            <Path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </>
        );

      case 'water_drop':
        return (
          <Path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" />
        );

      case 'check':
        return <Polyline points="20 6 9 17 4 12" />;

      case 'done_all':
        return (
          <>
            <Path d="M18 6 7 17l-5-5" />
            <Path d="m22 10-7.5 7.5L13 16" />
          </>
        );

      case 'content_copy':
      case 'copy':
        return (
          <>
            <Rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <Path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </>
        );

      case 'info':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Path d="M12 16v-4" />
            <Path d="M12 8h.01" />
          </>
        );

      case 'warning':
        return (
          <>
            <Path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
            <Path d="M12 9v4" />
            <Path d="M12 17h.01" />
          </>
        );

      case 'block':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Path d="m4.9 4.9 14.2 14.2" />
          </>
        );

      case 'inbox':
        return (
          <>
            <Polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
            <Path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          </>
        );

      case 'schedule':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Polyline points="12 6 12 12 16 14" />
          </>
        );

      case 'refresh':
        return (
          <>
            <Path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <Path d="M21 3v5h-5" />
            <Path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
            <Path d="M8 16H3v5" />
          </>
        );

      case 'more_vert':
        return (
          <>
            <Circle cx="12" cy="12" r="1" />
            <Circle cx="12" cy="5" r="1" />
            <Circle cx="12" cy="19" r="1" />
          </>
        );

      case 'more_horiz':
        return (
          <>
            <Circle cx="12" cy="12" r="1" />
            <Circle cx="19" cy="12" r="1" />
            <Circle cx="5" cy="12" r="1" />
          </>
        );

      case 'auto_awesome':
        return (
          <>
            <Path
              d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"
              fill={effectiveFill}
            />
            <Path d="M5 3v4" fill="none" />
            <Path d="M19 17v4" fill="none" />
            <Path d="M3 5h4" fill="none" />
            <Path d="M17 19h4" fill="none" />
          </>
        );

      case 'public':
      case 'language':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
            <Path d="M2 12h20" />
          </>
        );

      case 'translate':
        return (
          <>
            <Path d="m5 8 6 6" />
            <Path d="m4 14 6-6 2-3" />
            <Path d="M2 5h12" />
            <Path d="M7 2h1" />
            <Path d="m22 22-5-10-5 10" />
            <Path d="M14 18h6" />
          </>
        );

      case 'dark_mode':
        return <Path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />;

      case 'light_mode':
        return (
          <>
            <Circle cx="12" cy="12" r="4" />
            <Path d="M12 2v2" />
            <Path d="M12 20v2" />
            <Path d="m4.93 4.93 1.41 1.41" />
            <Path d="m17.66 17.66 1.41 1.41" />
            <Path d="M2 12h2" />
            <Path d="M20 12h2" />
            <Path d="m6.34 17.66-1.41 1.41" />
            <Path d="m19.07 4.93-1.41 1.41" />
          </>
        );

      case 'settings':
        return (
          <>
            <Circle cx="12" cy="12" r="3" />
            <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </>
        );

      case 'logout':
        return (
          <>
            <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <Polyline points="16 17 21 12 16 7" />
            <Line x1="21" y1="12" x2="9" y2="12" />
          </>
        );

      case 'login':
        return (
          <>
            <Path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            <Polyline points="10 17 15 12 10 7" />
            <Line x1="15" y1="12" x2="3" y2="12" />
          </>
        );

      case 'lock':
        return (
          <>
            <Rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </>
        );

      case 'mail':
        return (
          <>
            <Rect width="20" height="16" x="2" y="4" rx="2" />
            <Path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </>
        );

      case 'pin_drop':
      case 'location_on':
        return (
          <>
            <Path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
            <Circle cx="12" cy="10" r="3" />
          </>
        );

      case 'chevron_down':
      case 'arrow_drop_down':
      case 'expand_more':
      case 'keyboard_arrow_down':
        return <Path d="m6 9 6 6 6-6" />;

      case 'chevron_up':
      case 'arrow_drop_up':
      case 'expand_less':
      case 'keyboard_arrow_up':
        return <Path d="m18 15-6-6-6 6" />;

      case 'call':
      case 'phone':
        return (
          <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
        );

      case 'phone_iphone':
      case 'smartphone':
        return (
          <>
            <Rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
            <Line x1="12" y1="18" x2="12.01" y2="18" />
          </>
        );

      case 'cancel':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Path d="m15 9-6 6" />
            <Path d="m9 9 6 6" />
          </>
        );

      case 'error_outline':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Line x1="12" y1="8" x2="12" y2="12" />
            <Line x1="12" y1="16" x2="12.01" y2="16" />
          </>
        );

      case 'check_box':
        return (
          <>
            <Rect width="18" height="18" x="3" y="3" rx="3" />
            <Path d="m9 12 2 2 4-4" />
          </>
        );

      case 'check_box_outline_blank':
        return <Rect width="18" height="18" x="3" y="3" rx="2" />;

      case 'visibility':
        return (
          <>
            <Path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <Circle cx="12" cy="12" r="3" />
          </>
        );

      case 'visibility_off':
        return (
          <>
            <Path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
            <Path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
            <Path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
            <Line x1="2" y1="2" x2="22" y2="22" />
          </>
        );

      case 'verified':
      case 'verified_user':
        return (
          <>
            <Path
              d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"
              fill={effectiveFill}
            />
            <Path d="m9 12 2 2 4-4" fill="none" />
          </>
        );

      case 'open_with':
        return (
          <>
            <Polyline points="5 9 2 12 5 15" />
            <Polyline points="9 5 12 2 15 5" />
            <Polyline points="15 19 12 22 9 19" />
            <Polyline points="19 9 22 12 19 15" />
            <Line x1="2" y1="12" x2="22" y2="12" />
            <Line x1="12" y1="2" x2="12" y2="22" />
          </>
        );

      case 'crop':
        return (
          <>
            <Path d="M6 2v14a2 2 0 0 0 2 2h14" />
            <Path d="M18 22V8a2 2 0 0 0-2-2H2" />
          </>
        );

      case 'zoom_in':
        return (
          <>
            <Circle cx="11" cy="11" r="8" />
            <Line x1="21" y1="21" x2="16.65" y2="16.65" />
            <Line x1="11" y1="8" x2="11" y2="14" />
            <Line x1="8" y1="11" x2="14" y2="11" />
          </>
        );

      case 'zoom_out':
        return (
          <>
            <Circle cx="11" cy="11" r="8" />
            <Line x1="21" y1="21" x2="16.65" y2="16.65" />
            <Line x1="8" y1="11" x2="14" y2="11" />
          </>
        );

      case 'restart_alt':
        return (
          <>
            <Path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <Path d="M3 3v5h5" />
          </>
        );

      case 'fullscreen':
        return (
          <>
            <Path d="M8 3H5a2 2 0 0 0-2 2v3" />
            <Path d="M21 8V5a2 2 0 0 0-2-2h-3" />
            <Path d="M3 16v3a2 2 0 0 0 2 2h3" />
            <Path d="M16 21h3a2 2 0 0 0 2-2v-3" />
          </>
        );

      case 'domain':
      case 'building':
      case 'local_hospital':
        return (
          <>
            <Path d="M3 21h18" />
            <Path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
            <Path d="M9 7h1" />
            <Path d="M14 7h1" />
            <Path d="M9 11h1" />
            <Path d="M14 11h1" />
            <Path d="M9 15h1" />
            <Path d="M14 15h1" />
            <Path d="M10 21v-3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v3" />
          </>
        );

      case 'calendar':
      case 'calendar_today':
      case 'event':
        return (
          <>
            <Rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
            <Line x1="16" y1="2" x2="16" y2="6" />
            <Line x1="8" y1="2" x2="8" y2="6" />
            <Line x1="3" y1="10" x2="21" y2="10" />
          </>
        );

      case 'check_circle':
        return (
          <>
            <Circle cx="12" cy="12" r="10" />
            <Polyline points="9 12 11 14 15 10" />
          </>
        );

      case 'volume_up':
        return (
          <>
            <Polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <Path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <Path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </>
        );

      default:
        return <Circle cx="12" cy="12" r="8" />;
    }
  };

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round">
        {renderPaths()}
      </Svg>
    </View>
  );
}
