import Peer, { DataConnection } from 'peerjs';
import { removeNexusRoomPresence, syncNexusRoomPresence } from '../firebase';
import { ClassId, PeerStatePayload, PlayerRole, RoomPlayerEntry, WorldSyncEvent } from './types';

const VALID_CLASSES = new Set<ClassId>([
  'wizard',
  'archer',
  'knight',
  'priest',
  'rogue',
  'necromancer',
]);

export interface PeerMultiplayerCallbacks {
  getLocalState: () => PeerStatePayload | null;
  getPresenceExtra?: () => { level?: number; classId?: ClassId; gold?: number; profs?: string };
  onRemoteState: (peerId: string, payload: PeerStatePayload) => void;
  onWorldEvent?: (ev: WorldSyncEvent) => void;
  onRemoteLeave: (peerId: string) => void;
  onClearAllRemotes: () => void;
  onWorldPlayersUpdated?: (players: RoomPlayerEntry[]) => void;
}

function parseWorldSyncEvent(raw: unknown): WorldSyncEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind !== 'world_event') return null;
  if (
    obj.type === 'door_relocated' &&
    typeof obj.removedDoorId === 'string' &&
    obj.newDoor &&
    typeof obj.newDoor === 'object'
  ) {
    return obj as unknown as WorldSyncEvent;
  }
  if (
    obj.type === 'chest_relocated' &&
    typeof obj.chestId === 'number' &&
    typeof obj.opened === 'boolean' &&
    typeof obj.x === 'number' &&
    typeof obj.y === 'number'
  ) {
    return obj as unknown as WorldSyncEvent;
  }
  return null;
}

function parsePeerStatePayload(raw: unknown): PeerStatePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'world_event') return null;
  const uid = typeof obj.uid === 'string' ? obj.uid.trim().slice(0, 64) : undefined;
  const x = typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : null;
  const y = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : null;
  const vx = typeof obj.vx === 'number' && Number.isFinite(obj.vx) ? obj.vx : 0;
  const vy = typeof obj.vy === 'number' && Number.isFinite(obj.vy) ? obj.vy : 0;
  const hp = typeof obj.hp === 'number' && Number.isFinite(obj.hp) ? obj.hp : null;
  const maxHp = typeof obj.maxHp === 'number' && Number.isFinite(obj.maxHp) ? obj.maxHp : null;
  const mp = typeof obj.mp === 'number' && Number.isFinite(obj.mp) ? obj.mp : undefined;
  const maxMp = typeof obj.maxMp === 'number' && Number.isFinite(obj.maxMp) ? obj.maxMp : undefined;
  const cls = typeof obj.class === 'string' && VALID_CLASSES.has(obj.class as ClassId)
    ? (obj.class as ClassId)
    : null;
  const username = typeof obj.username === 'string' ? obj.username.trim().slice(0, 16) : '';
  const zone = typeof obj.zone === 'string' ? obj.zone.trim() : '';
  const region = typeof obj.region === 'string' ? obj.region.trim().slice(0, 48) : undefined;
  const timestamp =
    typeof obj.timestamp === 'number' && Number.isFinite(obj.timestamp) ? obj.timestamp : Date.now();
  const isAdmin = obj.isAdmin === true;
  const rawGlow = obj.armorGlowTier;
  const armorGlowTier =
    rawGlow === 'R' || rawGlow === 'UR' || rawGlow === 'MR' || rawGlow === 'G' ? rawGlow : null;
  const prestiged = obj.prestiged === true;

  if (x === null || y === null || hp === null || maxHp === null || !cls || !username || !zone) {
    return null;
  }
  return {
    uid,
    x,
    y,
    vx,
    vy,
    hp,
    maxHp,
    mp,
    maxMp,
    class: cls,
    username,
    zone,
    region,
    timestamp,
    isAdmin,
    armorGlowTier,
    prestiged,
  };
}

export class PeerMultiplayerClient {
  private callbacks: PeerMultiplayerCallbacks;
  private peer: Peer | null = null;
  private peerId: string | null = null;
  private initPromise: Promise<string | null> | null = null;
  private connections = new Map<string, DataConnection>();

  private currentZone: string | null = null;
  private uid: string | null = null;
  private username = 'PixelHero';
  private role: PlayerRole = 'player';
  private region = 'Nexus';

  private broadcastRafId: number | null = null;
  private lastBroadcastRafMs = 0;
  private broadcastAccumMs = 0;
  private heartbeatTimer: number | null = null;
  private destroyed = false;
  private enterSeq = 0;

  constructor(callbacks: PeerMultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public async enterZone(
    zone: string,
    uid: string,
    username: string,
    role: PlayerRole = 'player',
    region = 'Nexus'
  ): Promise<void> {
    if (this.destroyed || !zone || !uid) return;

    const seq = ++this.enterSeq;
    const zoneChanged = this.currentZone !== zone;
    this.currentZone = zone;
    this.uid = uid;
    this.username = username.trim().slice(0, 16) || 'PixelHero';
    this.role = role;
    this.region = region.trim().slice(0, 48) || zone;

    if (zoneChanged) {
      this.closeAllConnections();
      this.callbacks.onClearAllRemotes();
    }

    this.ensureLoopsRunning();

    const myPeerId = await this.ensurePeerInitialized();
    if (!myPeerId || this.destroyed || seq !== this.enterSeq || this.currentZone !== zone) {
      return;
    }

    await this.syncAndConnect(zone, uid, this.username, this.role, this.region, myPeerId);
  }

  public updatePresenceMeta(region: string, username?: string, role?: PlayerRole): void {
    const cleanRegion = region.trim().slice(0, 48);
    if (cleanRegion) this.region = cleanRegion;
    if (username !== undefined) {
      this.username = username.trim().slice(0, 16) || 'PixelHero';
    }
    if (role !== undefined) {
      this.role = role;
    }
    if (this.destroyed || !this.currentZone || !this.uid || !this.peerId) return;
    void this.syncAndConnect(this.currentZone, this.uid, this.username, this.role, this.region, this.peerId);
  }

  public async leave(): Promise<void> {
    this.enterSeq++;
    const prevUid = this.uid;
    const prevPeerId = this.peerId;

    this.currentZone = null;
    this.uid = null;
    this.stopLoops();
    this.closeAllConnections();
    this.callbacks.onClearAllRemotes();

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore destroy errors
      }
      this.peer = null;
      this.peerId = null;
      this.initPromise = null;
    }

    if (prevUid) {
      await removeNexusRoomPresence(prevUid, prevPeerId);
    }
  }

  public broadcastWorldEvent(ev: WorldSyncEvent): void {
    if (this.destroyed || this.connections.size === 0) return;
    for (const conn of this.connections.values()) {
      if (conn.open) {
        try {
          conn.send(ev);
        } catch {
          // ignore transient WebRTC send errors
        }
      }
    }
  }

  public destroy(): void {
    this.destroyed = true;
    void this.leave();
  }

  private ensurePeerInitialized(): Promise<string | null> {
    if (this.peer && !this.peer.destroyed && this.peerId) {
      return Promise.resolve(this.peerId);
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = new Promise<string | null>((resolve) => {
      try {
        const peer = new Peer({ debug: 0 });
        this.peer = peer;
        let settled = false;

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(this.peerId);
          }
        }, 8000);

        peer.on('open', (id) => {
          this.peerId = id;
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            resolve(id);
          }
        });

        peer.on('connection', (conn) => {
          this.attachConnection(conn);
        });

        peer.on('disconnected', () => {
          if (!this.destroyed && this.currentZone && !peer.destroyed) {
            try {
              peer.reconnect();
            } catch {
              // ignore reconnect failure
            }
          }
        });

        peer.on('error', () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            resolve(null);
          }
        });

        peer.on('close', () => {
          this.peerId = null;
          this.initPromise = null;
        });
      } catch {
        this.initPromise = null;
        resolve(null);
      }
    });

    return this.initPromise;
  }

  private async syncAndConnect(
    zone: string,
    uid: string,
    username: string,
    role: PlayerRole,
    region: string,
    myPeerId: string
  ): Promise<void> {
    const local = this.callbacks.getLocalState();
    const extra = this.callbacks.getPresenceExtra?.() ?? {};
    const tx = local ? Math.max(0, Math.floor(local.x / 32)) : 0;
    const ty = local ? Math.max(0, Math.floor(local.y / 32)) : 0;
    const selfEntry: RoomPlayerEntry = {
      peerId: myPeerId,
      uid,
      username,
      zone,
      region: local?.region || region,
      tx,
      ty,
      role,
      level: extra.level,
      classId: extra.classId ?? local?.class,
      gold: extra.gold,
      profs: extra.profs,
      prestiged: local?.prestiged === true,
      updatedAt: Date.now(),
    };
    const activePeers: RoomPlayerEntry[] = await syncNexusRoomPresence(selfEntry);

    if (this.destroyed || this.currentZone !== zone || !this.peer || this.peer.destroyed) {
      return;
    }

    const dedupedWorld = new Map<string, RoomPlayerEntry>();
    for (const p of activePeers) {
      if (p.uid === uid && p.peerId !== myPeerId) continue;
      dedupedWorld.set(p.uid, p);
    }
    dedupedWorld.set(uid, selfEntry);
    this.callbacks.onWorldPlayersUpdated?.(Array.from(dedupedWorld.values()));

    const sameZonePeers = activePeers.filter(
      (p) => p.zone === zone && p.peerId !== myPeerId && p.uid !== uid
    );
    const desiredPeerIds = new Set(sameZonePeers.map((p) => p.peerId));

    // Prune connections to peers no longer listed in this zone
    for (const [remoteId, conn] of this.connections.entries()) {
      if (!desiredPeerIds.has(remoteId)) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        this.connections.delete(remoteId);
        this.callbacks.onRemoteLeave(remoteId);
      }
    }

    // Connect via WebRTC data channel to every active peer in the same zone
    for (const remote of sameZonePeers) {
      if (this.connections.has(remote.peerId)) continue;
      try {
        const conn = this.peer.connect(remote.peerId, { reliable: false });
        this.attachConnection(conn);
      } catch {
        // Ignore single-peer WebRTC connect failures
      }
    }
  }

  private attachConnection(conn: DataConnection): void {
    const remotePeerId = conn.peer;
    if (!remotePeerId || remotePeerId === this.peerId) return;

    const existing = this.connections.get(remotePeerId);
    if (existing && existing !== conn) {
      try {
        existing.close();
      } catch {
        // ignore
      }
    }
    this.connections.set(remotePeerId, conn);

    conn.on('open', () => {
      // Send initial snapshot immediately upon channel open
      const payload = this.callbacks.getLocalState();
      if (payload && conn.open) {
        try {
          conn.send(payload);
        } catch {
          // ignore
        }
      }
    });

    conn.on('data', (raw) => {
      const worldEv = parseWorldSyncEvent(raw);
      if (worldEv) {
        this.callbacks.onWorldEvent?.(worldEv);
        return;
      }
      const payload = parsePeerStatePayload(raw);
      if (!payload || !this.currentZone) return;
      if (payload.uid && this.uid && payload.uid === this.uid) {
        this.callbacks.onRemoteLeave(remotePeerId);
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }
      if (payload.zone !== this.currentZone) {
        this.callbacks.onRemoteLeave(remotePeerId);
        return;
      }
      this.callbacks.onRemoteState(remotePeerId, payload);
    });

    const handleDisconnect = () => {
      if (this.connections.get(remotePeerId) === conn) {
        this.connections.delete(remotePeerId);
      }
      this.callbacks.onRemoteLeave(remotePeerId);
    };

    conn.on('close', handleDisconnect);
    conn.on('error', handleDisconnect);
  }

  private ensureLoopsRunning(): void {
    if (this.broadcastRafId === null) {
      // Broadcast player state 20 times per second (50ms step) using a rAF timestamp accumulator
      this.lastBroadcastRafMs = performance.now();
      this.broadcastAccumMs = 0;
      const BROADCAST_INTERVAL_MS = 50;

      const tick = (now: number) => {
        if (this.destroyed || !this.currentZone) {
          this.broadcastRafId = null;
          return;
        }

        const elapsed = Math.min(250, Math.max(0, now - this.lastBroadcastRafMs));
        this.lastBroadcastRafMs = now;
        this.broadcastAccumMs += elapsed;

        if (this.broadcastAccumMs >= BROADCAST_INTERVAL_MS) {
          this.broadcastAccumMs %= BROADCAST_INTERVAL_MS;
          if (this.connections.size > 0) {
            const payload = this.callbacks.getLocalState();
            if (payload) {
              for (const conn of this.connections.values()) {
                if (conn.open) {
                  try {
                    conn.send(payload);
                  } catch {
                    // ignore transient WebRTC send errors
                  }
                }
              }
            }
          }
        }

        this.broadcastRafId = window.requestAnimationFrame(tick);
      };

      this.broadcastRafId = window.requestAnimationFrame(tick);
    }

    if (this.heartbeatTimer === null) {
      // Refresh rooms/nexus presence every 15s (<30s TTL) without spamming Firestore
      this.heartbeatTimer = window.setInterval(() => {
        if (
          this.destroyed ||
          !this.currentZone ||
          !this.uid ||
          !this.peerId ||
          !this.peer ||
          this.peer.destroyed
        ) {
          return;
        }
        const local = this.callbacks.getLocalState();
        const name = local?.username ?? this.username;
        const reg = local?.region ?? this.region;
        void this.syncAndConnect(this.currentZone, this.uid, name, this.role, reg, this.peerId);
      }, 15000);
    }
  }

  private stopLoops(): void {
    if (this.broadcastRafId !== null) {
      window.cancelAnimationFrame(this.broadcastRafId);
      this.broadcastRafId = null;
    }
    this.broadcastAccumMs = 0;
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private closeAllConnections(): void {
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
  }
}
