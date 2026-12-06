/** Путь к сертификату своего удостоверяющего центра — его ставят на телефон. */
export const CA_CERT: string;

/** Сертификат сервера для HTTPS в локальной сети; null — openssl не найден, сервер работает по http. */
export function ensureLocalCert(options?: { log?: (message: string) => void }): { cert: Buffer; key: Buffer } | null;
