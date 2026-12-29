/** Kho đề công khai: ai cũng đọc được, chỉ người có mã đăng mới thêm, thay hoặc gỡ. */
import { DurableObject } from 'cloudflare:workers';

export const MAX_SIZE = 80 * 1024 * 1024;
const MAX_TOTAL = 4 * 1024 ** 3; // gói miễn phí của Cloudflare cho 5 GB
const PART = 1024 * 1024; // mỗi dòng SQLite chứa tối đa 2 MB

const reply = (status, error) => Response.json(error ? { error } : { ok: true }, { status });

export class Library extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS de (id TEXT PRIMARY KEY, v TEXT NOT NULL, meta TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS phan (id TEXT, v TEXT, n INTEGER, data BLOB NOT NULL, PRIMARY KEY (id, v, n))');
  }

  list() {
    return this.sql.exec('SELECT id, meta, size, at FROM de ORDER BY at DESC').toArray().map(({ id, meta, size, at }) => ({ ...JSON.parse(meta), id, size, at }));
  }

  remove(id) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM de WHERE id = ?', id);
      this.sql.exec('DELETE FROM phan WHERE id = ?', id);
    });
  }

  async fetch(req) {
    const id = new URL(req.url).pathname.slice(1);
    return req.method === 'PUT' ? this.save(id, req) : this.load(id);
  }

  async save(id, req) {
    // Phần sót lại của lần đăng dở trước đó.
    this.sql.exec('DELETE FROM phan WHERE NOT EXISTS (SELECT 1 FROM de WHERE de.id = phan.id AND de.v = phan.v)');
    const other = this.sql.exec('SELECT COALESCE(SUM(size), 0) AS s FROM de WHERE id <> ?', id).one().s;
    const v = crypto.randomUUID();
    let buf = new Uint8Array(PART), used = 0, n = 0, size = 0;
    const flush = () => {
      this.sql.exec('INSERT INTO phan (id, v, n, data) VALUES (?, ?, ?, ?)', id, v, n++, buf.slice(0, used).buffer);
      used = 0;
    };
    const drop = () => this.sql.exec('DELETE FROM phan WHERE v = ?', v);
    try {
      for await (const chunk of req.body) {
        size += chunk.length;
        if (size > MAX_SIZE) { drop(); return reply(413, 'Đề nặng quá 80 MB. Hãy dùng file nghe nhẹ hơn.'); }
        if (other + size > MAX_TOTAL) { drop(); return reply(507, 'Kho đề đã đầy. Hãy gỡ bớt đề cũ.'); }
        for (let at = 0; at < chunk.length;) {
          const k = Math.min(PART - used, chunk.length - at);
          buf.set(chunk.subarray(at, at + k), used);
          used += k; at += k;
          if (used === PART) flush();
        }
      }
    } catch (e) { drop(); throw e; }
    if (used) flush();
    if (size !== Number(req.headers.get('x-size'))) { drop(); return reply(400, 'Đề tải lên chưa trọn vẹn. Hãy đăng lại.'); }
    const at = Date.now();
    const ok = this.ctx.storage.transactionSync(() => {
      if (this.sql.exec('SELECT COUNT(*) AS c FROM phan WHERE v = ?', v).one().c !== n) return false;
      this.sql.exec('INSERT OR REPLACE INTO de (id, v, meta, size, at) VALUES (?, ?, ?, ?, ?)', id, v, decodeURIComponent(req.headers.get('x-meta')), size, at);
      this.sql.exec('DELETE FROM phan WHERE id = ? AND v <> ?', id, v);
      return true;
    });
    if (!ok) { drop(); return reply(409, 'Có người đang đăng cùng lúc. Hãy đăng lại.'); }
    return Response.json({ id, at });
  }

  load(id) {
    const de = this.sql.exec('SELECT v FROM de WHERE id = ?', id).toArray()[0];
    if (!de) return reply(404, 'Đề này không còn trên web.');
    let n = 0;
    const next = () => this.sql.exec('SELECT data FROM phan WHERE id = ? AND v = ? AND n = ?', id, de.v, n).toArray()[0];
    return new Response(new ReadableStream({
      pull: c => {
        const p = next();
        n++;
        if (p) c.enqueue(new Uint8Array(p.data)); else c.close();
      },
    }));
  }
}
