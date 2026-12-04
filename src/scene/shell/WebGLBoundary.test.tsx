import { act, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { useSceneStore } from '@/stores/scene';
import { detectWebGL, resetWebGLCache } from './detectWebGL';
import { WebGLBoundary } from './WebGLBoundary';

function mockGetContext(ok: boolean) {
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
    ok && (type === 'webgl2' || type === 'webgl') ? ({ getExtension: () => ({ loseContext: () => {} }) } as unknown as WebGL2RenderingContext) : null) as never);
}

function Boom(): never {
  throw new Error('context creation failed');
}

beforeEach(() => {
  resetWebGLCache();
  window.history.replaceState(null, '', '/');
  useSceneStore.setState({ webgl: null });
});

afterEach(() => vi.restoreAllMocks());

describe('detectWebGL', () => {
  it('detects a WebGL context and caches the result', () => {
    const spy = mockGetContext(true);
    expect(detectWebGL()).toBe(true);
    expect(detectWebGL()).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('returns false without WebGL', () => {
    mockGetContext(false);
    expect(detectWebGL()).toBe(false);
  });

  it('honours ?webgl=0', () => {
    mockGetContext(true);
    window.history.replaceState(null, '', '/?webgl=0');
    expect(detectWebGL()).toBe(false);
  });
});

describe('WebGLBoundary', () => {
  it('renders a neutral placeholder on the server', () => {
    const html = renderToString(
      <WebGLBoundary fallback={<p>grid</p>}>
        <p>scene</p>
      </WebGLBoundary>,
    );
    expect(html).toContain('scene-placeholder');
    expect(html).not.toContain('grid');
    expect(html).not.toContain('scene<');
  });

  it('renders children when WebGL works and stores the result', () => {
    mockGetContext(true);
    render(
      <WebGLBoundary fallback={<p>grid</p>}>
        <p>scene</p>
      </WebGLBoundary>,
    );
    expect(screen.getByText('scene')).toBeInTheDocument();
    expect(useSceneStore.getState().webgl).toBe(true);
  });

  it('renders the fallback without WebGL', () => {
    mockGetContext(false);
    render(
      <WebGLBoundary fallback={<p>grid</p>}>
        <p>scene</p>
      </WebGLBoundary>,
    );
    expect(screen.getByText('grid')).toBeInTheDocument();
    expect(useSceneStore.getState().webgl).toBe(false);
  });

  it('switches to the fallback when the 3D tree throws', () => {
    mockGetContext(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <WebGLBoundary fallback={<p>grid</p>}>
        <Boom />
      </WebGLBoundary>,
    );
    expect(screen.getByText('grid')).toBeInTheDocument();
    expect(useSceneStore.getState().webgl).toBe(false);
  });

  it('switches to the fallback on webglcontextlost', () => {
    mockGetContext(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <WebGLBoundary fallback={<p>grid</p>}>
        <canvas data-testid="c" />
      </WebGLBoundary>,
    );
    act(() => {
      screen.getByTestId('c').dispatchEvent(new Event('webglcontextlost'));
    });
    expect(screen.getByText('grid')).toBeInTheDocument();
    expect(useSceneStore.getState().webgl).toBe(false);
  });
});
