declare module 'sql.js' {
  interface SqlStatement {
    run(params?: unknown[]): { changes?: number };
    all(params?: unknown[]): unknown[];
    get(params?: unknown[]): unknown;
    free(): void;
  }

  interface SqlDatabase {
    prepare(sql: string): SqlStatement;
    run(sql: string, params?: unknown[]): { changes?: number };
    export(): Uint8Array;
    close(): void;
  }

  interface SqlApi {
    Database: new (data?: Uint8Array | string) => SqlDatabase;
  }

  function sqlInit(): Promise<SqlApi>;
  export default sqlInit;
}
