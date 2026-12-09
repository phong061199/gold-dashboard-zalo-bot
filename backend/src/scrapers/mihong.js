// Nguồn: api.mihong.com — REST API trực tiếp của Mi Hồng, tốc độ cực nhanh (<0.3s),
// hoàn toàn không cần Playwright / Chromium headless, tiết kiệm 95% RAM và CPU.

const { CATEGORIES } = require('./common/parseGoldTable');

const MIHONG_API_URL = 'https://api.mihong.com/v1/gold-prices?market=domestic';
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'x-market': 'mihong',
  'Accept': 'application/json, text/plain, */*',
};

// Quy đổi từ đơn vị chỉ sang lượng: 1 lượng = 10 chỉ
const CHI_TO_LUONG = 10;

const CODE_META = {
  SJC: { name: 'Vàng miếng SJC', catKey: '24k_mieng_nhan', order: 1 },
  '999': { name: 'Nhẫn tròn trơn 999 (24K)', catKey: '24k_mieng_nhan', order: 2 },
  '985': { name: 'Vàng 985 (Nữ trang 24K)', catKey: '24k_nu_trang', order: 3 },
  '980': { name: 'Vàng 980 (Nữ trang)', catKey: '24k_nu_trang', order: 4 },
  '950': { name: 'Vàng 950', catKey: '24k_nu_trang', order: 5 },
  '750': { name: 'Vàng Tây 18K (750)', catKey: '18k_22k', order: 6 },
  '680': { name: 'Vàng Tây 680 (16.3K)', catKey: '18k_22k', order: 7 },
  '610': { name: 'Vàng Tây 14K (610)', catKey: '14k_610', order: 8 },
  '580': { name: 'Vàng Tây 580 (14K)', catKey: '14k_610', order: 9 },
  '410': { name: 'Vàng Tây 10K (410)', catKey: '10k_khac', order: 10 },
};

async function fetchMiHong() {
  const res = await fetch(MIHONG_API_URL, {
    headers: HEADERS,
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`Mi Hồng API HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list) || !list.length) {
    throw new Error('Mi Hồng API: Dữ liệu rỗng');
  }

  const items = [];
  for (const item of list) {
    const code = String(item.code || '').trim();
    const meta = CODE_META[code] || {
      name: `Vàng Mi Hồng ${code}`,
      catKey: '24k_mieng_nhan',
      order: 99,
    };
    const cat = CATEGORIES[meta.catKey] || CATEGORIES['24k_mieng_nhan'];

    const buyPerChi = Number(item.buyingPrice) || 0;
    const sellPerChi = Number(item.sellingPrice) || 0;

    // Chuẩn hóa ra đơn vị Đồng / Lượng
    const buy = buyPerChi * CHI_TO_LUONG;
    const sell = sellPerChi * CHI_TO_LUONG;

    items.push({
      name: meta.name,
      code,
      buy,
      sell,
      spread: sell > 0 && buy > 0 ? sell - buy : 0,
      category: cat.id,
      categoryName: cat.name,
      categoryShortName: cat.shortName,
      categoryIcon: cat.icon,
      order: cat.order,
      originalDate: item.dateTime || null,
    });
  }

  // Dòng flagship: Nhẫn tròn trơn 999 hoặc SJC
  const flagshipItem = items.find((i) => i.code === '999') || items.find((i) => i.code === 'SJC') || items[0];

  return {
    brand: 'Mi Hồng',
    buy: flagshipItem.buy,
    sell: flagshipItem.sell,
    updatedAt: Date.now(),
    typeLabel: flagshipItem.name,
    items,
  };
}

module.exports = { fetchMiHong };
