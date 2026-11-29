export const offlineLease = 48 * 60 * 60 * 1000;

export function isOfflineLeaseValid(verifiedAt: number, now = Date.now()) {
  return Number.isFinite(verifiedAt) && verifiedAt <= now && now - verifiedAt < offlineLease;
}

export function isTemporarilyUnavailable(error: { status: number; code: string }) {
  return (error.status === 0 && ['OFFLINE', 'TIMEOUT'].includes(error.code)) || [502, 503, 504].includes(error.status);
}

export function offlineDataKey(session: string, organization: string, school: string, role: string, capabilities: string[]) {
  return `data:${JSON.stringify([session, organization, school, role, [...capabilities].sort()])}:`;
}
