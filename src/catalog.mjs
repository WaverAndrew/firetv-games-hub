import { readdir, readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';

export class GameCatalog {
  constructor({ catalogDir, dataDir }) {
    this.catalogDir = catalogDir;
    this.dataDir = dataDir;
    this.stateFile = path.join(dataDir, 'installed.json');
    this.games = new Map();
    this.state = {
      installed: {},
      stats: {},
      recentMatches: []
    };
  }

  async init() {
    await mkdir(this.dataDir, { recursive: true });
    await this.loadCatalog();
    await this.loadState();
  }

  async loadCatalog() {
    this.games.clear();
    let entries = [];
    try {
      entries = await readdir(this.catalogDir, { withFileTypes: true });
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(this.catalogDir, entry.name, 'manifest.json');
      try {
        const raw = await readFile(manifestPath, 'utf8');
        const manifest = JSON.parse(raw);
        if (manifest?.id) {
          this.games.set(manifest.id, manifest);
        }
      } catch (err) {
        console.error(`Failed loading catalog manifest ${manifestPath}:`, err.message);
      }
    }
  }

  async loadState() {
    try {
      const raw = await readFile(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.state = {
          installed: parsed.installed || {},
          stats: parsed.stats || {},
          recentMatches: Array.isArray(parsed.recentMatches) ? parsed.recentMatches.slice(0, 20) : []
        };
      }
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      const now = new Date().toISOString();
      for (const [id, manifest] of this.games.entries()) {
        if (manifest.defaultInstalled) {
          this.state.installed[id] = { installedAt: now, version: manifest.version || '1.0.0' };
        }
      }
      await this.saveState();
    }
  }

  async saveState() {
    const tmp = this.stateFile + '.tmp';
    await writeFile(tmp, JSON.stringify(this.state, null, 2));
    await rename(tmp, this.stateFile);
  }

  list() {
    const items = [];
    for (const manifest of this.games.values()) {
      const inst = this.state.installed[manifest.id] || null;
      const stat = this.state.stats[manifest.id] || { plays: 0, lastPlayedAt: null };
      items.push({
        ...manifest,
        installed: Boolean(inst),
        installedAt: inst?.installedAt || null,
        plays: stat.plays || 0,
        lastPlayedAt: stat.lastPlayedAt || null
      });
    }
    // Sort: installed first, then pong first, then alphabetical
    items.sort((a, b) => {
      if (a.installed !== b.installed) return a.installed ? -1 : 1;
      if (a.id === 'pong') return -1;
      if (b.id === 'pong') return 1;
      return a.name.localeCompare(b.name);
    });
    return items;
  }

  get(id) {
    const manifest = this.games.get(id);
    if (!manifest) return null;
    const inst = this.state.installed[id] || null;
    const stat = this.state.stats[id] || { plays: 0, lastPlayedAt: null };
    return {
      ...manifest,
      installed: Boolean(inst),
      installedAt: inst?.installedAt || null,
      plays: stat.plays || 0,
      lastPlayedAt: stat.lastPlayedAt || null
    };
  }

  isInstalled(id) {
    return this.games.has(id) && Boolean(this.state.installed[id]);
  }

  async install(id) {
    const manifest = this.games.get(id);
    if (!manifest) throw Object.assign(new Error('Game not found in catalog'), { status: 404 });
    this.state.installed[id] = {
      installedAt: new Date().toISOString(),
      version: manifest.version || '1.0.0'
    };
    await this.saveState();
    return this.get(id);
  }

  async uninstall(id) {
    if (!this.games.has(id)) throw Object.assign(new Error('Game not found'), { status: 404 });
    delete this.state.installed[id];
    await this.saveState();
    return this.get(id);
  }

  async recordMatch(gameId, summary) {
    if (!this.state.stats[gameId]) this.state.stats[gameId] = { plays: 0, lastPlayedAt: null };
    this.state.stats[gameId].plays += 1;
    this.state.stats[gameId].lastPlayedAt = new Date().toISOString();
    if (summary) {
      this.state.recentMatches.unshift({
        gameId,
        at: new Date().toISOString(),
        ...summary
      });
      this.state.recentMatches = this.state.recentMatches.slice(0, 20);
    }
    await this.saveState();
  }

  getRecentMatches() {
    return this.state.recentMatches;
  }
}
