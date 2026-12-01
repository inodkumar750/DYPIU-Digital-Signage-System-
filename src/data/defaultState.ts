/**
 * Empty-state seeds for the CMS.
 *
 * Every collection below is intentionally empty: media, playlists, screens,
 * groups, campaigns, users, activities and notifications come only from the
 * NEXORA API (MySQL + the dynamic uploads folder). Nothing here is displayed
 * as "sample" content — while the API is unreachable the UI shows honest
 * empty states instead of invented data.
 *
 * DEFAULT_SETTINGS holds only product defaults (the brand theme, sensible
 * playback defaults). Every university-specific field is left blank and is
 * filled in by the admin under Settings; values saved on the server win.
 */
import {
  ActivityEvent,
  Campaign,
  MediaAsset,
  NotificationItem,
  Playlist,
  PublishJob,
  ScreenDevice,
  ScreenGroup,
  UniversitySettings,
  UserAccount,
} from '../types/signage';

export interface CampaignPerformanceDatum {
  date: string;
  label: string;
  activeScreens: number;
  impressions: number;
  syncRate: number;
}

export const EMPTY_MEDIA_ASSETS: MediaAsset[] = [];
export const EMPTY_PLAYLISTS: Playlist[] = [];
export const EMPTY_CAMPAIGNS: Campaign[] = [];
export const EMPTY_SCREENS: ScreenDevice[] = [];
export const EMPTY_SCREEN_GROUPS: ScreenGroup[] = [];
export const EMPTY_PUBLISH_JOBS: PublishJob[] = [];
export const EMPTY_USERS: UserAccount[] = [];
export const EMPTY_ACTIVITIES: ActivityEvent[] = [];
export const EMPTY_NOTIFICATIONS: NotificationItem[] = [];

/** No telemetry is invented: the charts show "no data yet" until the server reports real plays. */
export const EMPTY_CAMPAIGN_PERFORMANCE_SERIES: CampaignPerformanceDatum[] = [];

/**
 * Product defaults, not university data. Theme colors match the NEXORA design
 * system and stay unless changed in Settings → Appearance. maxUploadSizeMb
 * mirrors the server limit (config.js: video up to 100 MB).
 */
export const DEFAULT_SETTINGS: UniversitySettings = {
  universityName: '',
  campusLocation: '',
  itDepartmentEmail: '',
  supportPhone: '',
  primaryColor: '#290044',
  secondaryColor: '#500071',
  accentColor: '#8A2A78',
  creamColor: '#EEE3B0',
  timezone: 'Asia/Kolkata (UTC+05:30)',
  dateFormat: 'YYYY-MM-DD',
  defaultImageDurationSeconds: 10,
  defaultTransition: 'Fade',
  showTvTicker: true,
  maxUploadSizeMb: 100,
  autoTranscodeVideo: false,
  notifyOfflineMinutes: 5,
  emailAlertsEnabled: false,
  playbackFailureAlerts: true,
  sessionTimeoutMinutes: 60,
  require2FAForAdmins: false,
  keycloakRealm: '',
};
