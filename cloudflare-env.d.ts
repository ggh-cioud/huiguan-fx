declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    OPEN_EXCHANGE_RATES_APP_ID?: string;
    BUCKET?: R2Bucket;
  }
}
