// Lưu trữ dữ liệu bằng file JSON — không cần DB ngoài, tối ưu cho Docker & Armbian.
// current.json  : snapshot giá mới nhất (toàn bộ chi tiết từng loại vàng)
// history.json  : chuỗi lịch sử gọn nhẹ theo thời gian (dùng để vẽ biểu đồ)

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CURRENT_FILE = path.join(DATA_DIR, 'current.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

// Giữ lịch sử tối đa 10000 điểm (~350 ngày nếu cào mỗi 15 phút, ~5MB)
const MAX_HISTORY_POINTS = 10000;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJsonSafe(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[store] Lỗi đọc ${file}:`, err.message);
    return fallback;
  }
}

function writeJsonSafe(file, data) {
  ensureDataDir();
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
}

function getCurrent() {
  return readJsonSafe(CURRENT_FILE, null);
}

function getHistory() {
  return readJsonSafe(HISTORY_FILE, []);
}

function extractGold610(snapshot) {
  const mh610 = snapshot.sources?.mihong?.items?.find((i) => i.code === '610' || i.name?.includes('610'));
  if (mh610 && mh610.buy && mh610.sell) return { buy: mh610.buy, sell: mh610.sell };

  const pnj610 = snapshot.sources?.pnj?.items?.find((i) => i.name?.includes('610'));
  if (pnj610 && pnj610.buy && pnj610.sell) return { buy: pnj610.buy, sell: pnj610.sell };

  const nd610 = snapshot.sources?.ngocdu?.items?.find((i) => i.name?.includes('610'));
  if (nd610 && nd610.buy && nd610.sell) return { buy: nd610.buy, sell: nd610.sell };

  return null;
}

/**
 * Lưu snapshot mới
 */
function saveSnapshot(snapshot) {
  writeJsonSafe(CURRENT_FILE, snapshot);

  const historyPoint = {
    timestamp: snapshot.timestamp,
    world: snapshot.world ? { price: snapshot.world.price } : null,
    sources: {
      sjc: snapshot.sources?.sjc ? { buy: snapshot.sources.sjc.buy, sell: snapshot.sources.sjc.sell } : null,
      pnj: snapshot.sources?.pnj ? { buy: snapshot.sources.pnj.buy, sell: snapshot.sources.pnj.sell } : null,
      mihong: snapshot.sources?.mihong ? { buy: snapshot.sources.mihong.buy, sell: snapshot.sources.mihong.sell } : null,
      ngocdu: snapshot.sources?.ngocdu ? { buy: snapshot.sources.ngocdu.buy, sell: snapshot.sources.ngocdu.sell } : null,
      doji: snapshot.sources?.doji ? { buy: snapshot.sources.doji.buy, sell: snapshot.sources.doji.sell } : null,
      btmc: snapshot.sources?.btmc ? { buy: snapshot.sources.btmc.buy, sell: snapshot.sources.btmc.sell } : null,
      sj9999: snapshot.sources?.sj9999 ? { buy: snapshot.sources.sj9999.buy, sell: snapshot.sources.sj9999.sell } : null,
      gold610: extractGold610(snapshot),
    },
  };

  const history = getHistory();
  history.push(historyPoint);
  while (history.length > MAX_HISTORY_POINTS) history.shift();
  writeJsonSafe(HISTORY_FILE, history);
}

/**
 * Lấy lịch sử N ngày gần nhất (1 = ngày, 7 = tuần, 30 = tháng, 90 = 3 tháng)
 */
function getHistorySince(days = 30, maxPoints = 300) {
  const all = getHistory();
  if (!all.length) return [];

  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  let filtered = all.filter((h) => h.timestamp >= cutoff);

  // Nếu người dùng chọn xem Theo Tháng hoặc 3 Tháng mà số điểm ít hơn 5 điểm, lấy các điểm gần nhất
  if (days >= 30 && filtered.length < 5 && all.length >= 5) {
    filtered = all.slice(-100);
  }

  if (filtered.length <= maxPoints) return filtered;

  // Với khung thời gian dài (>= 30 ngày, 90 ngày):
  // Các ngày cũ (> 3 ngày): gom 1 điểm chốt cuối mỗi ngày để biểu đồ dàn đều và không bị trùng lặp ngày
  // Các ngày gần nhất (<= 3 ngày): giữ độ mịn cao hơn
  if (days >= 30) {
    const recentCutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const oldPoints = filtered.filter((h) => h.timestamp < recentCutoff);
    const recentPoints = filtered.filter((h) => h.timestamp >= recentCutoff);

    const dailyMap = new Map();
    for (const pt of oldPoints) {
      const dStr = new Date(pt.timestamp + 7 * 3600 * 1000).toISOString().split('T')[0];
      dailyMap.set(dStr, pt);
    }
    const sampledOld = Array.from(dailyMap.values()).sort((a, b) => a.timestamp - b.timestamp);

    let sampledRecent = recentPoints;
    if (sampledRecent.length > 60) {
      const rStep = Math.ceil(sampledRecent.length / 60);
      sampledRecent = sampledRecent.filter((_, i) => i % rStep === 0);
    }

    const combined = [...sampledOld, ...sampledRecent].sort((a, b) => a.timestamp - b.timestamp);
    if (combined.length <= maxPoints) return combined;
    const step = Math.ceil(combined.length / maxPoints);
    return combined.filter((_, i) => i % step === 0);
  }

  const step = Math.ceil(filtered.length / maxPoints);
  return filtered.filter((_, i) => i % step === 0);
}

module.exports = { getCurrent, getHistory, getHistorySince, saveSnapshot };
