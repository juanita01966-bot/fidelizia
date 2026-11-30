import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const SCRIPT_PATH = path.join(ROOT_DIR, 'scripts', 'provision-client.mjs');
const SAMPLE_CONFIG = path.join(ROOT_DIR, 'brands', 'ejemplo-barberia.brand.json');
const SKILL_PATH = path.join(ROOT_DIR, '.agents', 'skills', 'fidelizia-factory', 'SKILL.md');

describe('Fidelizia Factory skill & provision-client CLI', () => {
  it('installs the workspace skill SKILL.md with valid frontmatter', () => {
    expect(fs.existsSync(SKILL_PATH)).toBe(true);
    const content = fs.readFileSync(SKILL_PATH, 'utf8');
    expect(content).toContain('name: fidelizia-factory');
    expect(content).toContain('brand-extractor');
    expect(content).toContain('scripts/provision-client.mjs');
  });

  it('prints CLI help with exit code 0', () => {
    const out = execFileSync(process.execPath, [SCRIPT_PATH, '--help'], { encoding: 'utf8' });
    expect(out).toContain('Fidelizia Factory — Provisioning CLI');
    expect(out).toContain('--dry-run');
  });

  it('normalizes a client brand manifest in --dry-run mode with bcrypt hashes and live URLs', () => {
    const out = execFileSync(
      process.execPath,
      [SCRIPT_PATH, '--config', SAMPLE_CONFIG, '--seed-demo-customer', '--dry-run'],
      { encoding: 'utf8' }
    );
    const parsed = JSON.parse(out) as {
      mode: string;
      merchant: {
        name: string;
        slug: string;
        business_vertical: string;
        stamps_needed: number;
      };
      employeesPreview: Array<{ role: string; pinHashed: boolean }>;
      urls: { join: string; scanner: string; heroPng: string };
      seedDemoCustomer: boolean;
    };

    expect(parsed.mode).toBe('dry-run');
    expect(parsed.merchant.name).toBe('Barbería El Rey');
    expect(parsed.merchant.slug).toBe('barberia-el-rey');
    expect(parsed.merchant.business_vertical).toBe('barbershop');
    expect(parsed.merchant.stamps_needed).toBe(6);
    expect(parsed.employeesPreview).toHaveLength(2);
    expect(parsed.employeesPreview.every((e) => e.pinHashed)).toBe(true);
    expect(parsed.urls.join).toContain('/join/barberia-el-rey');
    expect(parsed.urls.scanner).toContain('/scanner/barberia-el-rey');
    expect(parsed.urls.heroPng).toContain('/api/v1/wallet/assets/barberia-el-rey/hero.png');
    expect(parsed.seedDemoCustomer).toBe(true);
  });
});
