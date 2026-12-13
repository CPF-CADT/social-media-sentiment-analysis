/// <reference types="vite/client" />

declare const __ALLOW_MOCK__: boolean;

interface ImportMetaEnv {
  readonly VITE_DATA_MODE?: 'api' | 'mock';
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
