export {
  ACTIVE_SESSION_STORAGE_KEY,
  SESSION_IDLE_CHECK_INTERVAL_MS,
  SESSION_IDLE_TIMEOUT_MS,
  STREAK_MILESTONES,
  calculateFocusStreak,
  getStreakMilestone,
  getUnlockedMilestones,
  useSessionManager,
  useSessionStore,
  type ActiveSessionState,
  type SessionStoreState,
  type StreakMilestone,
} from "./useSessionManager";

export {
  SessionReviewModal,
  type SessionReviewModalProps,
} from "./SessionReviewModal";
