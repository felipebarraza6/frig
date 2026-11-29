/**
 * Declaración mínima de `qz-tray` (el paquete no trae tipos).
 * Solo cubre la superficie que usa `src/lib/printing/qz-pos.ts`.
 */
declare module "qz-tray" {
  export interface QzConfig {
    readonly printer: string | string[] | null;
  }

  export interface QzSecurity {
    setCertificatePromise(
      handler: (resolve: (value: string | null) => void, reject: (reason?: unknown) => void) => void,
      options?: Record<string, unknown>,
    ): void;
    setSignaturePromise(
      handler: (toSign: string) => (resolve: (value?: string) => void, reject: (reason?: unknown) => void) => void,
    ): void;
    setSignatureAlgorithm(algorithm: string): void;
  }

  export interface Qz {
    websocket: {
      isActive(): boolean;
      connect(options?: Record<string, unknown>): Promise<void>;
      disconnect(): Promise<void>;
    };
    printers: {
      find(query?: string): Promise<string[] | string>;
      details(): Promise<Array<{ name: string; [key: string]: unknown }>>;
    };
    configs: {
      create(printer: string | string[] | null, options?: Record<string, unknown>): QzConfig;
    };
    print(configs: QzConfig | QzConfig[], data: Array<Record<string, unknown>>): Promise<void>;
    security: QzSecurity;
    version?: string;
  }

  const qz: Qz;
  export default qz;
}
