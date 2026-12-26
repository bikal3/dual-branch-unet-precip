import '@testing-library/jest-dom';

// jsdom draws nothing and has no network: components must still render around their maps.
HTMLCanvasElement.prototype.getContext = (() => null) as never;
global.fetch = jest.fn(() => new Promise(() => {})) as never;
