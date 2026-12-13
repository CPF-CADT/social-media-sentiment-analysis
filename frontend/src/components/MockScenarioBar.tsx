import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import {
  getMockScenario,
  setDemoRole,
  setMockScenario,
  subscribeMockScenario,
} from '../api/mockTransport';
import { apiClient, type MockScenario } from '../api';
import { useAuthState } from './AuthGuard';

const SCENARIOS: { value: MockScenario; label: string }[] = [
  { value: 'normal', label: 'Normal workspace' },
  { value: 'empty', label: 'Empty state' },
  { value: 'in_progress_only', label: 'First analysis running' },
  { value: 'paused_quota', label: 'Quota paused' },
  { value: 'failed', label: 'Failed jobs' },
  { value: 'warnings', label: 'Completed with warnings' },
  { value: 'no_model', label: 'Model unavailable (503)' },
  { value: 'verified_model', label: 'Verified 85% model' },
  { value: 'unauthorized', label: 'Signed out (401)' },
  { value: 'network_error', label: 'Server unreachable' },
];

export function MockScenarioBar() {
  const queryClient = useQueryClient();
  const { user } = useAuthState();
  const [scenario, setScenarioState] = useState<MockScenario>(() => getMockScenario());
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    return subscribeMockScenario(() => {
      setScenarioState(getMockScenario());
    });
  }, []);

  const handleScenarioChange = (next: MockScenario) => {
    setMockScenario(next);
    setScenarioState(next);
    void queryClient.invalidateQueries();
  };

  const handleRoleSwitch = (role: 'user' | 'admin') => {
    setDemoRole(role);
    void queryClient.invalidateQueries();
  };

  const handleReplayOnboarding = async () => {
    await apiClient.updateMe({ onboarding_completed: false });
    void queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  return (
    <div className="border-t border-[#e8eeeb] pt-2.5 mt-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 text-[12px] font-medium text-[#146c4b] hover:text-[#15211d]"
      >
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Demo test scenarios</span>
        </span>
        <span className="font-mono text-[11px]">{expanded ? 'Hide' : scenario}</span>
      </button>

      {expanded && (
        <div className="mt-2.5 space-y-2.5">
          <div>
            <label htmlFor="demo-scenario-select" className="block text-[11px] text-[#51605b]">
              Scenario
            </label>
            <select
              id="demo-scenario-select"
              value={scenario}
              onChange={(e) => handleScenarioChange(e.target.value as MockScenario)}
              className="mt-1 w-full rounded-lg border border-[#e8eeeb] bg-white px-2.5 py-1.5 text-[12px] text-[#15211d]"
            >
              {SCENARIOS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleRoleSwitch('user')}
              className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                user?.role === 'user'
                  ? 'border-[#1f9d74] bg-[#1f9d74] text-white'
                  : 'border-[#e8eeeb] bg-white text-[#51605b]'
              }`}
            >
              Creator
            </button>
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                user?.role === 'admin'
                  ? 'border-[#1f9d74] bg-[#1f9d74] text-white'
                  : 'border-[#e8eeeb] bg-white text-[#51605b]'
              }`}
            >
              Admin
            </button>
          </div>

          {user && (
            <button
              type="button"
              onClick={handleReplayOnboarding}
              className="w-full rounded-lg border border-[#e8eeeb] bg-white px-2.5 py-1 text-[11px] font-medium text-[#51605b] hover:text-[#15211d]"
            >
              Replay onboarding
            </button>
          )}
        </div>
      )}
    </div>
  );
}
