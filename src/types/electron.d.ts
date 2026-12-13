import type { ValorAPI } from '../../electron/lib/valor-api-types';

declare global {
  interface Window {
    valorAPI: ValorAPI;
  }
}

export {};
