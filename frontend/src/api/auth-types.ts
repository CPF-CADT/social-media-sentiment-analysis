import type { AuthUser } from './generated';
export type { AuthUser, Login as LoginRequest, Register as RegisterRequest, Session as AuthResponse } from './generated';
export type UpdateProfileRequest = Partial<Pick<AuthUser, 'display_name' | 'onboarding_completed'>>;
export type UserRole = AuthUser['role'];
