export interface RewardStatus {
  awarded: boolean;
  reason: string;
}

export async function grantRewardForExistingPet<T extends RewardStatus>(
  petExists: boolean,
  eventId: string,
  experience: number,
  grant: (eventId: string, experience: number) => Promise<T>
): Promise<T | { awarded: false; reason: "no-pet" }> {
  if (!petExists) return { awarded: false, reason: "no-pet" };
  return grant(eventId, experience);
}
