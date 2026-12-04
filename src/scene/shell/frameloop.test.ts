import fc from 'fast-check';
import { resolveFrameloop, useFrameloopStore } from './frameloop';
import { beginLoading, useLoadingStore } from './loadingStore';

describe('resolveFrameloop', () => {
  it('never renders while hidden or off-screen, otherwise always/demand', () => {
    fc.assert(
      fc.property(fc.constantFrom('auto' as const, 'always' as const), fc.boolean(), fc.boolean(), fc.nat(5), (mode, hidden, visible, animating) => {
        const r = resolveFrameloop({ mode, hidden, visible, animating });
        if (hidden || !visible) expect(r).toBe('never');
        else if (mode === 'always' || animating > 0) expect(r).toBe('always');
        else expect(r).toBe('demand');
      }),
    );
  });
});

describe('useFrameloopStore', () => {
  beforeEach(() => useFrameloopStore.setState({ animating: 0, revealing: 0 }));

  it('counts holds and releases idempotently', () => {
    const { hold } = useFrameloopStore.getState();
    const a = hold();
    const r = hold('reveal');
    expect(useFrameloopStore.getState()).toMatchObject({ animating: 2, revealing: 1 });
    r();
    r();
    expect(useFrameloopStore.getState()).toMatchObject({ animating: 1, revealing: 0 });
    a();
    a();
    expect(useFrameloopStore.getState()).toMatchObject({ animating: 0, revealing: 0 });
  });
});

describe('loadingStore', () => {
  beforeEach(() => useLoadingStore.setState({ pending: 0 }));

  it('reference-counts and never goes negative', () => {
    const e1 = beginLoading();
    const e2 = beginLoading();
    expect(useLoadingStore.getState().pending).toBe(2);
    e1();
    e1();
    expect(useLoadingStore.getState().pending).toBe(1);
    e2();
    useLoadingStore.getState().end();
    expect(useLoadingStore.getState().pending).toBe(0);
  });
});
