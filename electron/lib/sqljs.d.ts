// Minimal typings for the parts of sql.js that Valor uses.
declare module 'sql.js' {
  type SqlValue = string | number | null | Uint8Array;

  interface Statement {
    bind(params?: SqlValue[]): boolean;
    step(): boolean;
    getAsObject(): Record<string, SqlValue>;
    free(): boolean;
  }

  interface Database {
    run(sql: string, params?: SqlValue[]): Database;
    exec(sql: string): unknown[];
    prepare(sql: string): Statement;
    getRowsModified(): number;
    export(): Uint8Array;
    close(): void;
  }

  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer) => Database;
  }

  export default function initSqlJs(config?: { locateFile?: (file: string) => string }): Promise<SqlJsStatic>;
}
