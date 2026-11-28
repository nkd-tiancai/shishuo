function localDayNumber(timestamp: number): number {
  const date = new Date(timestamp);
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) /
      (24 * 60 * 60 * 1000)
  );
}

export function calculateLearningStreak(
  currentStreak: number,
  lastClassAt: number,
  timestamp: number
): number {
  if (!lastClassAt) return 1;

  const daysDiff = localDayNumber(timestamp) - localDayNumber(lastClassAt);
  if (daysDiff === 0) return currentStreak;
  if (daysDiff === 1) return currentStreak + 1;
  return 1;
}
