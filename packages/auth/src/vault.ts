import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProviderId, StoredCredential } from './types.js';

interface VaultData {
  version: 1;
  credentials: Partial<Record<ProviderId, StoredCredential>>;
}

export class CredentialVault {
  private readonly dir: string;
  private readonly vaultPath: string;
  private readonly keyPath: string;

  constructor(baseDir?: string) {
    this.dir = baseDir ?? path.join(os.homedir(), '.ai-nexus');
    this.vaultPath = path.join(this.dir, 'vault.enc');
    this.keyPath = path.join(this.dir, '.vault.key');
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.dir)) {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    }
  }

  private getOrCreateMasterKey(): Buffer {
    this.ensureDir();
    const machineSalt = `${os.hostname()}:${os.userInfo().username}:ai-nexus-v1`;
    if (fs.existsSync(this.keyPath)) {
      const raw = fs.readFileSync(this.keyPath, 'utf8').trim();
      return crypto.scryptSync(raw, machineSalt, 32);
    }
    const secret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(this.keyPath, secret, { encoding: 'utf8', mode: 0o600 });
    return crypto.scryptSync(secret, machineSalt, 32);
  }

  private readVault(): VaultData {
    if (!fs.existsSync(this.vaultPath)) {
      return { version: 1, credentials: {} };
    }
    try {
      const payload = JSON.parse(fs.readFileSync(this.vaultPath, 'utf8')) as {
        iv: string;
        tag: string;
        data: string;
      };
      const key = this.getOrCreateMasterKey();
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(payload.iv, 'hex'),
      );
      decipher.setAuthTag(Buffer.from(payload.tag, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(payload.data, 'hex')),
        decipher.final(),
      ]).toString('utf8');
      return JSON.parse(decrypted) as VaultData;
    } catch {
      return { version: 1, credentials: {} };
    }
  }

  private writeVault(data: VaultData): void {
    this.ensureDir();
    const key = this.getOrCreateMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(data), 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    const payload = {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    };
    fs.writeFileSync(this.vaultPath, JSON.stringify(payload, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  get(providerId: ProviderId): StoredCredential | undefined {
    return this.readVault().credentials[providerId];
  }

  getAll(): Partial<Record<ProviderId, StoredCredential>> {
    return this.readVault().credentials;
  }

  set(cred: StoredCredential): void {
    const vault = this.readVault();
    vault.credentials[cred.providerId] = cred;
    this.writeVault(vault);
  }

  delete(providerId: ProviderId): void {
    const vault = this.readVault();
    delete vault.credentials[providerId];
    this.writeVault(vault);
  }
}
