import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Loader2, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  apiClient,
  ApiRequestError,
  clearAuthSession,
  mapErrorCodeMessage,
  updateAuthUser,
  type DateRangePreset,
  type UserSettings,
} from '../api';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { useAuthState } from '../components/AuthGuard';
import { ErrorState, SkeletonBlock } from '../components/StateBlocks';

const TIMEZONE_OPTIONS = [
  'UTC',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Phnom_Penh',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuthState();

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: ({ signal }) => apiClient.getSettings({ signal }),
  });

  const [form, setForm] = useState<UserSettings | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [profileSaved, setProfileSaved] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (settingsQuery.data) {
      setForm(settingsQuery.data);
    }
  }, [settingsQuery.data]);

  useEffect(() => {
    if (user?.display_name) {
      setDisplayName(user.display_name);
    }
  }, [user?.display_name]);

  const timezoneChoices = useMemo(() => {
    const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const set = new Set(TIMEZONE_OPTIONS);
    if (localTz) set.add(localTz);
    if (form?.timezone) set.add(form.timezone);
    return Array.from(set);
  }, [form?.timezone]);

  const isDirty = useMemo(() => {
    if (!form || !settingsQuery.data) return false;
    const s = settingsQuery.data;
    return (
      form.include_neutral !== s.include_neutral ||
      form.default_date_range !== s.default_date_range ||
      Math.abs(form.confidence_threshold - s.confidence_threshold) > 0.001 ||
      form.exclude_repeated_text !== s.exclude_repeated_text ||
      form.timezone !== s.timezone
    );
  }, [form, settingsQuery.data]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const saveSettingsMutation = useMutation({
    mutationFn: (payload: UserSettings) =>
      apiClient.updateSettings({
        include_neutral: payload.include_neutral,
        default_date_range: payload.default_date_range,
        confidence_threshold: payload.confidence_threshold,
        exclude_repeated_text: payload.exclude_repeated_text,
        timezone: payload.timezone,
      }),
    onSuccess: (updated) => {
      setForm(updated);
      queryClient.setQueryData(['settings'], updated);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setSavedFeedback('Analysis settings saved.');
    },
  });

  const saveProfileMutation = useMutation({
    mutationFn: (name: string) => apiClient.updateMe({ display_name: name.trim() }),
    onSuccess: (updatedUser) => {
      updateAuthUser(updatedUser);
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 3000);
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: () => apiClient.deleteMe(confirmEmail.trim()),
    onSuccess: () => {
      queryClient.clear();
      clearAuthSession();
      navigate('/login', { replace: true });
    },
    onError: (err) => {
      setDeleteError(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not delete account.'
      );
    },
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1
          tabIndex={-1}
          className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none"
        >
          Settings & Account
        </h1>
        <p className="mt-1 text-[15px] text-[#71817b]">
          Configure default dashboard filters, confidence thresholds, and account preferences.
        </p>
      </div>

      {isDirty && (
        <div
          role="status"
          className="rounded-xl border border-[#e8893a]/40 bg-[#e8893a]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#9c4c11]"
        >
          <span>You have unsaved settings changes.</span>
          <button
            type="button"
            onClick={() => settingsQuery.data && setForm(settingsQuery.data)}
            className="font-medium underline"
          >
            Discard changes
          </button>
        </div>
      )}

      {settingsQuery.isLoading && <SkeletonBlock className="h-80 w-full rounded-2xl" />}

      {settingsQuery.isError && (
        <ErrorState
          title="Could not load settings"
          message={
            settingsQuery.error instanceof ApiRequestError
              ? mapErrorCodeMessage(settingsQuery.error.code, settingsQuery.error.message)
              : 'Failed to load user settings.'
          }
          onRetry={() => settingsQuery.refetch()}
        />
      )}

      {form && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSavedFeedback(null);
            saveSettingsMutation.mutate(form);
          }}
          className="ci-card p-6 space-y-6"
        >
          <div className="space-y-1">
            <h2 className="font-display text-[18px] font-semibold text-[#15211d]">
              Analysis preferences
            </h2>
            <p className="text-[13px] text-[#71817b]">
              Settings apply to upcoming views and reports without rewriting historical runs.
            </p>
          </div>

          <div className="space-y-5">
            {/* Include Neutral */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.include_neutral}
                onChange={(e) => {
                  setSavedFeedback(null);
                  setForm({ ...form, include_neutral: e.target.checked });
                }}
                className="mt-1 h-4 w-4 accent-[#1f9d74]"
              />
              <div>
                <span className="block text-[14px] font-medium text-[#15211d]">
                  Include neutral comments in reports
                </span>
                <span className="block text-[12.5px] text-[#71817b]">
                  When enabled, Neutral predictions are included alongside Positive and Negative in
                  summary exports.
                </span>
              </div>
            </label>

            {/* Exclude Repeated Text */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.exclude_repeated_text}
                onChange={(e) => {
                  setSavedFeedback(null);
                  setForm({ ...form, exclude_repeated_text: e.target.checked });
                }}
                className="mt-1 h-4 w-4 accent-[#1f9d74]"
              />
              <div>
                <span className="block text-[14px] font-medium text-[#15211d]">
                  Collapse repeated identical comments in aggregates
                </span>
                <span className="block text-[12.5px] text-[#71817b]">
                  Counts duplicate copy-paste comments once in summary shares while keeping every
                  row visible in Comment Explorer.
                </span>
              </div>
            </label>

            {/* Default Date Range */}
            <div>
              <label
                htmlFor="settings-date-range"
                className="block text-[13.5px] font-medium text-[#15211d]"
              >
                Default date range
              </label>
              <select
                id="settings-date-range"
                value={form.default_date_range}
                onChange={(e) => {
                  setSavedFeedback(null);
                  setForm({
                    ...form,
                    default_date_range: e.target.value as DateRangePreset,
                  });
                }}
                className="mt-1.5 w-full sm:w-64 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="all">All time</option>
              </select>
            </div>

            {/* Confidence Threshold */}
            <div className="space-y-2">
              <label
                htmlFor="settings-threshold-range"
                className="block text-[13.5px] font-medium text-[#15211d]"
              >
                Low-confidence threshold (0.50 – 0.95)
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <input
                  id="settings-threshold-range"
                  type="range"
                  min={0.5}
                  max={0.95}
                  step={0.01}
                  value={form.confidence_threshold}
                  onChange={(e) => {
                    setSavedFeedback(null);
                    setForm({ ...form, confidence_threshold: Number(e.target.value) });
                  }}
                  className="w-full sm:w-64 accent-[#1f9d74]"
                />
                <input
                  type="number"
                  aria-label="Low-confidence threshold numeric value"
                  min={0.5}
                  max={0.95}
                  step={0.01}
                  value={form.confidence_threshold}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!Number.isNaN(num)) {
                      setSavedFeedback(null);
                      setForm({
                        ...form,
                        confidence_threshold: Math.min(0.95, Math.max(0.5, num)),
                      });
                    }
                  }}
                  className="w-24 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-1.5 font-num text-[14px] text-[#15211d]"
                />
              </div>
              {settingsQuery.data?.calibration_note && (
                <p className="text-[12.5px] text-[#51605b]">
                  {settingsQuery.data.calibration_note}
                </p>
              )}
            </div>

            {/* Timezone */}
            <div>
              <label
                htmlFor="settings-timezone"
                className="block text-[13.5px] font-medium text-[#15211d]"
              >
                Timezone
              </label>
              <select
                id="settings-timezone"
                value={form.timezone}
                onChange={(e) => {
                  setSavedFeedback(null);
                  setForm({ ...form, timezone: e.target.value });
                }}
                className="mt-1.5 w-full sm:w-72 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
              >
                {timezoneChoices.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {saveSettingsMutation.isError && (
            <div
              role="alert"
              className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 px-4 py-3 text-[13px] text-[#9c2b1e]"
            >
              {saveSettingsMutation.error instanceof ApiRequestError
                ? mapErrorCodeMessage(
                    saveSettingsMutation.error.code,
                    saveSettingsMutation.error.message
                  )
                : 'Could not save settings. Your edits have been preserved.'}
            </div>
          )}

          {savedFeedback && (
            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 px-4 py-2.5 text-[13px] font-medium text-[#146c4b]"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{savedFeedback}</span>
            </div>
          )}

          <div className="flex justify-end border-t border-[#e8eeeb] pt-4">
            <button
              type="submit"
              disabled={saveSettingsMutation.isPending || !isDirty}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {saveSettingsMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>Save settings</span>
            </button>
          </div>
        </form>
      )}

      {/* Account Section */}
      <section aria-label="Account profile" className="ci-card p-6 space-y-5">
        <h2 className="font-display text-[18px] font-semibold text-[#15211d]">Account</h2>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!displayName.trim()) return;
            saveProfileMutation.mutate(displayName);
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="account-email"
              className="block text-[13px] font-medium text-[#71817b]"
            >
              Email address (read-only)
            </label>
            <input
              id="account-email"
              type="email"
              readOnly
              value={user?.email ?? ''}
              className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#f4f8f5] px-3.5 py-2.5 text-[14px] text-[#51605b]"
            />
          </div>

          <div>
            <label
              htmlFor="account-display-name"
              className="block text-[13px] font-medium text-[#15211d]"
            >
              Display name
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <input
                id="account-display-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="flex-1 min-w-[220px] rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  saveProfileMutation.isPending ||
                  !displayName.trim() ||
                  displayName.trim() === user?.display_name
                }
                className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2.5 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5] disabled:opacity-50"
              >
                {saveProfileMutation.isPending ? 'Saving...' : 'Update name'}
              </button>
            </div>
            {profileSaved && (
              <p role="status" className="mt-1.5 text-[12.5px] font-medium text-[#146c4b]">
                Display name updated.
              </p>
            )}
          </div>
        </form>

        <div className="border-t border-[#e8eeeb] pt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[14px] font-semibold text-[#9c2b1e]">Delete account</h3>
            <p className="text-[12.5px] text-[#71817b]">
              Permanently deletes your account and removes all stored videos, runs, and reports
              within 30 days.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmEmail('');
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[#9c2b1e]/35 bg-[#e8893a]/10 px-4 py-2 text-[13.5px] font-medium text-[#9c2b1e] hover:bg-[#e8893a]/18 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete my account</span>
          </button>
        </div>
      </section>

      <AccessibleDialog
        open={deleteOpen}
        onClose={() => {
          if (!deleteAccountMutation.isPending) setDeleteOpen(false);
        }}
        title="Delete my account"
        description="This action cannot be undone. Your account is deactivated immediately and all associated data is permanently removed within 30 days."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!user || confirmEmail.trim() !== user.email) return;
            deleteAccountMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="flex items-start gap-2.5 rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/10 p-3.5 text-[13px] text-[#9c2b1e]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Type your account email (<strong className="font-mono">{user?.email}</strong>) below to
              confirm deletion.
            </span>
          </div>

          <div>
            <label
              htmlFor="delete-confirm-email"
              className="block text-[13px] font-medium text-[#15211d]"
            >
              Confirm email
            </label>
            <input
              id="delete-confirm-email"
              type="email"
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder={user?.email ?? ''}
              className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#9c2b1e] focus:bg-white focus:outline-none"
            />
          </div>

          {deleteError && (
            <p role="alert" className="text-[13px] text-[#9c2b1e]">
              {deleteError}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={deleteAccountMutation.isPending}
              onClick={() => setDeleteOpen(false)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                deleteAccountMutation.isPending ||
                !user ||
                confirmEmail.trim() !== user.email
              }
              className="rounded-xl bg-[#9c2b1e] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#7d2217] disabled:opacity-50"
            >
              {deleteAccountMutation.isPending ? 'Deleting...' : 'Delete permanently'}
            </button>
          </div>
        </form>
      </AccessibleDialog>
    </div>
  );
}
