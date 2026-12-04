import { roleFromRpc } from './auth';
import { DEMO_MESSAGES, demoSeedBlock } from './demo';

describe('demoSeedBlock', () => {
  it('blocks demo admins on seed rows only', () => {
    expect(demoSeedBlock('demo', { is_seed: true }, 'delete')).toBe(DEMO_MESSAGES.seedDelete);
    expect(demoSeedBlock('demo', { is_seed: true }, 'edit')).toBe(DEMO_MESSAGES.seedEdit);
    expect(demoSeedBlock('demo', { is_seed: false }, 'delete')).toBeNull();
    expect(demoSeedBlock('demo', null, 'delete')).toBeNull();
  });

  it('never blocks owners', () => {
    expect(demoSeedBlock('owner', { is_seed: true }, 'delete')).toBeNull();
    expect(demoSeedBlock('owner', { is_seed: true }, 'edit')).toBeNull();
  });
});

describe('roleFromRpc', () => {
  it('maps is_owner() results', () => {
    expect(roleFromRpc({ data: true, error: null })).toBe('owner');
    expect(roleFromRpc({ data: false, error: null })).toBe('demo');
  });

  it('treats a missing function (no migration 0002) as owner and other errors as demo', () => {
    expect(roleFromRpc({ data: null, error: { code: 'PGRST202' } })).toBe('owner');
    expect(roleFromRpc({ data: null, error: { code: '500' } })).toBe('demo');
  });
});
