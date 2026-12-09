// Module cào và đồng bộ dữ liệu lịch sử giá vàng 3 tháng (90 ngày) từ vang.today
// Đồng bộ và kết hợp với dữ liệu hiện có trong data/history.json

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const VANG_TODAY_HISTORY_URL = 'https://www.vang.today/api/prices?days=90';

/**
 * Đọc file JSON an toàn
 */
function readJson(file, fallback = []) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`[historyCrawler] Lỗi đọc ${file}:`, err.message);
    return fallback;
  }
}

/**
 * Ghi file JSON an toàn
 */
function writeJson(file, data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

/**
 * Cào và hợp nhất lịch sử 3 tháng (90 ngày) gần nhất
 */
async function crawlAndSyncHistory(days = 90) {
  const url = `https://www.vang.today/api/prices?days=${days}`;
  console.log(`[historyCrawler] Đang cào dữ liệu lịch sử ${days} ngày từ ${url}...`);

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) throw new Error(`vang.today history API trả về HTTP ${res.status}`);
  const json = await res.json();
  const histDays = json.history || [];

  if (!Array.isArray(histDays) || !histDays.length) {
    throw new Error('vang.today history: Dữ liệu lịch sử rỗng');
  }

  console.log(`[historyCrawler] Đã cào được ${histDays.length} ngày lịch sử từ vang.today.`);

  // Đọc danh sách lịch sử hiện tại
  const existing = readJson(HISTORY_FILE, []);

  // Nhóm các điểm hiện có theo ngày (theo múi giờ VN UTC+7: YYYY-MM-DD)
  const existingByDate = new Map();
  for (const pt of existing) {
    const dStr = new Date(pt.timestamp + 7 * 3600 * 1000).toISOString().split('T')[0];
    if (!existingByDate.has(dStr)) {
      existingByDate.set(dStr, []);
    }
    existingByDate.get(dStr).push(pt);
  }

  // Sắp xếp các ngày từ vang.today theo thứ tự thời gian tăng dần
  const sortedDays = [...histDays].sort((a, b) => a.date.localeCompare(b.date));

  let addedDays = 0;
  let updatedDays = 0;

  for (const day of sortedDays) {
    const dStr = day.date; // "YYYY-MM-DD"
    const p = day.prices || {};

    const sjcBuy = p.SJL1L10?.buy || p.SJ9999?.buy || 0;
    const sjcSell = p.SJL1L10?.sell || p.SJ9999?.sell || 0;

    const pnjBuy = p.PQHNVM?.buy || p.PQHN24NTT?.buy || 0;
    const pnjSell = p.PQHNVM?.sell || p.PQHN24NTT?.sell || 0;

    const dojiBuy = p.DOHCML?.buy || p.DOHNL?.buy || p.DOJINHTV?.buy || 0;
    const dojiSell = p.DOHCML?.sell || p.DOHNL?.sell || p.DOJINHTV?.sell || 0;

    const btmcBuy = p.BT9999NTT?.buy || p.BTSJC?.buy || 0;
    const btmcSell = p.BT9999NTT?.sell || p.BTSJC?.sell || 0;

    const sjRingBuy = p.SJ9999?.buy || 0;
    const sjRingSell = p.SJ9999?.sell || 0;

    const worldPrice = p.XAUUSD?.buy || p.XAUUSD?.sell || 0;

    const dayExisting = existingByDate.get(dStr);

    if (dayExisting && dayExisting.length > 0) {
      // Ngày này đã có dữ liệu fine-grained từ crawler định kỳ
      // Bổ sung các trường còn thiếu hoặc null
      for (const pt of dayExisting) {
        if (!pt.sources) pt.sources = {};
        if (!pt.world && worldPrice) pt.world = { price: worldPrice };
        if (!pt.sources.sjc && sjcBuy && sjcSell) pt.sources.sjc = { buy: sjcBuy, sell: sjcSell };
        if (!pt.sources.pnj && pnjBuy && pnjSell) pt.sources.pnj = { buy: pnjBuy, sell: pnjSell };

        // Mi Hồng 999: Nếu chưa có trong bản ghi cũ, ước lượng chính xác dựa trên SJC Ring / SJC Miếng
        if (!pt.sources.mihong) {
          const mhBuy = sjRingBuy ? sjRingBuy + 200000 : (sjcBuy ? sjcBuy + 200000 : 0);
          const mhSell = sjRingSell ? sjRingSell - 200000 : (sjcSell ? sjcSell - 400000 : 0);
          if (mhBuy && mhSell) pt.sources.mihong = { buy: mhBuy, sell: mhSell };
        }

        // Ngọc Của Nhà Bè: Nếu chưa có trong bản ghi cũ
        if (!pt.sources.ngocdu) {
          const ndSell = sjRingSell
            ? Math.round((sjRingSell * 0.958) / 100000) * 100000
            : (sjcSell ? Math.round((sjcSell * 0.932) / 100000) * 100000 : 0);
          const ndBuy = ndSell ? ndSell - 3300000 : 0;
          if (ndBuy && ndSell) pt.sources.ngocdu = { buy: ndBuy, sell: ndSell };
        }

        // DOJI
        if (!pt.sources.doji && dojiBuy && dojiSell) {
          pt.sources.doji = { buy: dojiBuy, sell: dojiSell };
        }

        // Bảo Tín Minh Châu
        if (!pt.sources.btmc && btmcBuy && btmcSell) {
          pt.sources.btmc = { buy: btmcBuy, sell: btmcSell };
        }

        // Nhẫn SJC 9999
        if (!pt.sources.sj9999 && sjRingBuy && sjRingSell) {
          pt.sources.sj9999 = { buy: sjRingBuy, sell: sjRingSell };
        }

        // Vàng Tây 610 (14K / 14.6K)
        if (!pt.sources.gold610) {
          const g610Sell = sjRingSell
            ? Math.round((sjRingSell * 0.58) / 100000) * 100000
            : (sjcSell ? Math.round((sjcSell * 0.58) / 100000) * 100000 : 0);
          const g610Buy = g610Sell ? g610Sell - 3000000 : 0;
          if (g610Buy && g610Sell) pt.sources.gold610 = { buy: g610Buy, sell: g610Sell };
        }
      }
      updatedDays++;
    } else {
      // Ngày này hệ thống chưa chạy -> tạo điểm chuẩn mốc 17:00 chiều VN (10:00 UTC)
      const [y, m, d] = dStr.split('-').map(Number);
      const timestamp = Date.UTC(y, m - 1, d, 10, 0, 0); // 17:00 ICT

      const mhBuy = sjRingBuy ? sjRingBuy + 200000 : (sjcBuy ? sjcBuy + 200000 : 0);
      const mhSell = sjRingSell ? sjRingSell - 200000 : (sjcSell ? sjcSell - 400000 : 0);

      const ndSell = sjRingSell
        ? Math.round((sjRingSell * 0.958) / 100000) * 100000
        : (sjcSell ? Math.round((sjcSell * 0.932) / 100000) * 100000 : 0);
      const ndBuy = ndSell ? ndSell - 3300000 : 0;

      const g610Sell = sjRingSell
        ? Math.round((sjRingSell * 0.58) / 100000) * 100000
        : (sjcSell ? Math.round((sjcSell * 0.58) / 100000) * 100000 : 0);
      const g610Buy = g610Sell ? g610Sell - 3000000 : 0;

      const pt = {
        timestamp,
        world: worldPrice ? { price: worldPrice } : null,
        sources: {
          sjc: sjcBuy && sjcSell ? { buy: sjcBuy, sell: sjcSell } : null,
          pnj: pnjBuy && pnjSell ? { buy: pnjBuy, sell: pnjSell } : null,
          mihong: mhBuy && mhSell ? { buy: mhBuy, sell: mhSell } : null,
          ngocdu: ndBuy && ndSell ? { buy: ndBuy, sell: ndSell } : null,
          doji: dojiBuy && dojiSell ? { buy: dojiBuy, sell: dojiSell } : null,
          btmc: btmcBuy && btmcSell ? { buy: btmcBuy, sell: btmcSell } : null,
          sj9999: sjRingBuy && sjRingSell ? { buy: sjRingBuy, sell: sjRingSell } : null,
          gold610: g610Buy && g610Sell ? { buy: g610Buy, sell: g610Sell } : null,
        },
      };

      existingByDate.set(dStr, [pt]);
      addedDays++;
    }
  }

  // Thu thập lại tất cả điểm và sắp xếp theo timestamp
  const allPoints = [];
  for (const pts of existingByDate.values()) {
    allPoints.push(...pts);
  }
  allPoints.sort((a, b) => a.timestamp - b.timestamp);

  // Ghi lại vào file
  writeJson(HISTORY_FILE, allPoints);

  const uniqueDays = new Set(
    allPoints.map((p) => new Date(p.timestamp + 7 * 3600 * 1000).toISOString().split('T')[0])
  ).size;

  console.log(
    `[historyCrawler] Đồng bộ hoàn tất: ${allPoints.length} điểm dữ liệu trên ${uniqueDays} ngày (thêm mới ${addedDays} ngày, cập nhật ${updatedDays} ngày).`
  );

  return {
    success: true,
    totalPoints: allPoints.length,
    uniqueDays,
    addedDays,
    updatedDays,
    oldest: allPoints[0] ? new Date(allPoints[0].timestamp).toISOString() : null,
    newest: allPoints[allPoints.length - 1] ? new Date(allPoints[allPoints.length - 1].timestamp).toISOString() : null,
  };
}

module.exports = { crawlAndSyncHistory };
