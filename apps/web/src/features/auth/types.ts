export interface Membership {
  tenantId: string
  tenantName: string
  tenantSlug: string
  role: 'Organizer' | 'Admin' | 'Referee' | 'Coach' | 'Statistician'
}

export interface UserProfile {
  id: string
  login: string
  displayName: string
  email: string | null
  isSuperAdmin: boolean
  tenantId: string | null
  tenantName: string | null
  tenantSlug: string | null
  role: Membership['role'] | null
  memberships: Membership[]
}

export interface AuthResult {
  accessToken: string
  accessTokenExpiresAtUtc: string
  refreshToken: string
  refreshTokenExpiresAtUtc: string
  user: UserProfile
}
